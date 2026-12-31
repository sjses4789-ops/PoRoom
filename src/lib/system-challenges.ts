import type { SupabaseClient } from "@supabase/supabase-js";
import { todayKst, kstDayRangeUtc } from "@/lib/time";

export type SystemChallengeKind = "daily1k" | "daily5k" | "daily10k" | "monthly_draft";

export const SYSTEM_CHALLENGE_META: Record<
  SystemChallengeKind,
  { title: string; resetLabel: string; dailyTarget?: number }
> = {
  daily1k: { title: "매일 1천자 쓰기 챌린지", resetLabel: "매주 월요일 리셋", dailyTarget: 1000 },
  daily5k: { title: "매일 5천자 쓰기 챌린지", resetLabel: "매주 월요일 리셋", dailyTarget: 5000 },
  daily10k: { title: "매일 1만자 쓰기 챌린지", resetLabel: "매주 월요일 리셋", dailyTarget: 10000 },
  monthly_draft: { title: "매 달 초단 1완고 챌린지", resetLabel: "매 달 1일 리셋" },
};

// 챌린지 목록 카드가 전부 같은 색이라 구분이 어렵다는 피드백 — 종류별로
// 옅은 파스텔을 다르게 준다(관리자 임시 이벤트는 별도로 항상 빨간
// 계열을 쓰므로 여기 포함하지 않음, open/joined-system-challenge-card
// 참고).
export const SYSTEM_CHALLENGE_CARD_BG: Record<SystemChallengeKind, string> = {
  daily1k: "bg-[#eaf3fb] dark:bg-[#14222f]",
  daily5k: "bg-[#fdf6e3] dark:bg-[#2a2410]",
  daily10k: "bg-[#eaf7ef] dark:bg-[#122a1c]",
  monthly_draft: "bg-[#f2effa] dark:bg-[#211c2e]",
};

const CHALLENGE_TODO_CONTENT: Record<SystemChallengeKind, string> = {
  daily1k: "(챌린지) 1천자 쓰기",
  daily5k: "(챌린지) 5천자 쓰기",
  daily10k: "(챌린지) 1만자 쓰기",
  monthly_draft: "(챌린지) 초단 완고 치기",
};

// 할 일 "빠른 목록"에 지금 보여줘도 되는 항목인지 판단한다 — 수동으로
// 적은 할 일(for_date 없음)은 항상 보여주고, 챌린지 자동 생성 항목은
// 자기 기간(매일/이번 달)이 지나면 목록에서는 숨긴다(테이블에서
// 지우지는 않으므로 [개인] 페이지 "+더보기"의 날짜별 기록에는 계속
// 남는다).
export function isTodoRowActive(
  row: { content: string; for_date: string | null },
  today: string
): boolean {
  if (!row.for_date) return true;
  if (row.content === CHALLENGE_TODO_CONTENT.monthly_draft) {
    return row.for_date >= `${today.slice(0, 7)}-01`;
  }
  return row.for_date >= today;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function challengeWindow(kind: SystemChallengeKind, today: string) {
  const [y, m, d] = today.split("-").map(Number);
  if (kind === "monthly_draft") {
    const start = `${y}-${pad2(m)}-01`;
    const end = new Date(Date.UTC(y, m, 0)); // last day of this month
    return { start, end: end.toISOString().slice(0, 10) };
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = date.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = (weekday + 6) % 7;
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - diffToMonday);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { start: monday.toISOString().slice(0, 10), end: sunday.toISOString().slice(0, 10) };
}

/** kind 챌린지 행을 찾거나(없으면) 만들고, 주/월 경계를 넘었으면 기간을 새로 갱신한다. */
export async function ensureSystemChallenge(
  supabase: SupabaseClient,
  kind: SystemChallengeKind,
  creatorId: string
): Promise<string | null> {
  const today = todayKst();
  const window = challengeWindow(kind, today);
  const meta = SYSTEM_CHALLENGE_META[kind];

  const { data: existing } = await supabase
    .from("challenges")
    .select("id,start_date,end_date")
    .eq("kind", kind)
    .maybeSingle<{ id: string; start_date: string; end_date: string }>();

  if (existing) {
    if (existing.start_date !== window.start || existing.end_date !== window.end) {
      // 새 주/달로 넘어가면 기간만 새로 쓴다. 참여자는 그대로 둔다(본인이 '챌린지 취소'를 누를 때까지 유지, 0078).
      // 이 행은 처음 만든 사람만 고칠 수 있어서(RLS) 다른 사람이 직접 고치면 0건으로 조용히 실패한다 — 그래서 누구나 부를 수 있는
      // DB 함수(0077)로 갱신한다. 함수가 아직 없으면(0077 실행 전) 예전 방식(만든 사람일 때만 먹힌다)으로 시도한다.
      const { error: rollError } = await supabase.rpc("roll_system_challenge", {
        p_kind: kind,
        p_start: window.start,
        p_end: window.end,
      });
      if (rollError) {
        await supabase
          .from("challenges")
          .update({ start_date: window.start, end_date: window.end })
          .eq("id", existing.id);
      }
    }
    return existing.id;
  }

  const { data: created, error } = await supabase
    .from("challenges")
    .insert({
      type: "user",
      metric: "chars",
      title: meta.title,
      kind,
      visibility: "open",
      start_date: window.start,
      end_date: window.end,
      created_by: creatorId,
    })
    .select("id")
    .single();

  if (error || !created) {
    // 동시에 다른 요청이 먼저 만들었을 가능성 — 다시 조회.
    const { data: retry } = await supabase
      .from("challenges")
      .select("id")
      .eq("kind", kind)
      .maybeSingle<{ id: string }>();
    return retry?.id ?? null;
  }

  return created.id;
}

/**
 * 참여 중인 시스템 챌린지마다 "(챌린지) 매일 5천자 쓰기" 같은 항목을 할
 * 일 목록에 자동으로 넣어준다 — 하루(초단 완고는 그 달) 단위로 다시
 * 나타나야 하므로 for_date로 이미 오늘치가 있는지 확인 후 없을 때만
 * 추가한다. 지난 날짜/달의 항목은 지우지 않고 그대로 두되(날짜별 기록
 * 보존용) isTodoRowActive로 화면 표시에서만 걸러내고, 사용자가 이미
 * 지운(todo_dismissals) 조합은 오늘/이번 달치라도 다시 만들지 않는다.
 */
export async function ensureChallengeTodos(supabase: SupabaseClient, userId: string) {
  const today = todayKst();
  const monthStart = `${today.slice(0, 7)}-01`;

  const { data: participantRows } = await supabase
    .from("challenge_participants")
    .select("challenge_id")
    .eq("user_id", userId)
    .returns<{ challenge_id: string }[]>();
  const challengeIds = (participantRows ?? []).map((r) => r.challenge_id);
  if (!challengeIds.length) return;

  const { data: challengeRows } = await supabase
    .from("challenges")
    .select("kind")
    .in("id", challengeIds)
    .not("kind", "is", null)
    .returns<{ kind: SystemChallengeKind }[]>();
  if (!challengeRows?.length) return;

  // 예전엔 지난 날짜(매일)나 지난 달(초단 완고)의 자동 생성 항목을
  // 여기서 삭제해 목록에 안 쌓이게 했는데, 그러면 [개인] 페이지의
  // "+더보기" 날짜별 기록에서도 완전히 사라져버렸다 — 지금은 지우지
  // 않고 그대로 두고, 대신 화면에 보여줄 목록을 고를 때(아래
  // isTodoRowActive)만 기간이 지난 자동 생성 항목을 걸러낸다.

  const wanted = challengeRows.map((c) => ({
    content: CHALLENGE_TODO_CONTENT[c.kind],
    forDate: c.kind === "monthly_draft" ? monthStart : today,
  }));

  // 오늘치(초단 완고는 이번 달치)가 이미 있는지, 혹은 사용자가 이미
  // 지웠는지(todo_dismissals) 한 번씩의 쿼리로 확인한 뒤, 둘 다 아닌
  // 것만 추가한다 — 종류별로 왕복하지 않는다.
  const forDates = [...new Set(wanted.map((w) => w.forDate))];
  const [{ data: existingRows }, { data: dismissedRows }] = await Promise.all([
    supabase
      .from("todos")
      .select("content,for_date")
      .eq("user_id", userId)
      .in("for_date", forDates)
      .returns<{ content: string; for_date: string }[]>(),
    supabase
      .from("todo_dismissals")
      .select("content,for_date")
      .eq("user_id", userId)
      .in("for_date", forDates)
      .returns<{ content: string; for_date: string }[]>(),
  ]);
  const existingSet = new Set((existingRows ?? []).map((r) => `${r.content}|${r.for_date}`));
  const dismissedSet = new Set((dismissedRows ?? []).map((r) => `${r.content}|${r.for_date}`));

  const toInsert = wanted
    .filter((w) => !existingSet.has(`${w.content}|${w.forDate}`))
    .filter((w) => !dismissedSet.has(`${w.content}|${w.forDate}`))
    .map((w) => ({ user_id: userId, content: w.content, for_date: w.forDate, todo_date: today }));

  if (toInsert.length) {
    await supabase.from("todos").insert(toInsert);
  }

  // 방에서 목표를 이미 채운 뒤에 할 일이 처음 만들어지는 경우도 있어, 넣고 나서 한 번 더 확인한다.
  if (challengeRows.some((c) => SYSTEM_CHALLENGE_META[c.kind].dailyTarget)) {
    await completeChallengeTodos(supabase, userId, today);
  }

  // 이번 달 초단 완고를 이미 성공 체크했다면(할 일이 그 뒤에 만들어진 경우 포함) 완료로 맞춘다.
  if (challengeRows.some((c) => c.kind === "monthly_draft")) {
    const { data: done } = await supabase
      .from("activity_logs")
      .select("id")
      .eq("user_id", userId)
      .eq("type", "draft_done")
      .gte("created_at", kstDayRangeUtc(monthStart).startUtc)
      .limit(1);
    if (done?.length) await completeDraftTodo(supabase, userId, monthStart);
  }
}

/** 챌린지를 취소하면, 오늘(초단 완고는 이번 달)치로 자동으로 넣었던 아직 안 끝낸 할 일을 지운다. */
export async function removeChallengeTodo(supabase: SupabaseClient, userId: string, kind: SystemChallengeKind) {
  const today = todayKst();
  await supabase
    .from("todos")
    .delete()
    .eq("user_id", userId)
    .eq("for_date", kind === "monthly_draft" ? `${today.slice(0, 7)}-01` : today)
    .eq("content", CHALLENGE_TODO_CONTENT[kind])
    .is("completed_at", null);
}

/** monthStart 달의 "(챌린지) 초단 완고 치기" 할 일을 완료로 바꾼다. */
export async function completeDraftTodo(supabase: SupabaseClient, userId: string, monthStart: string) {
  await supabase
    .from("todos")
    .update({ completed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("for_date", monthStart)
    .eq("content", CHALLENGE_TODO_CONTENT.monthly_draft)
    .is("completed_at", null);
}

/**
 * date의 글자수 총합(모든 방 합산)이 하루 챌린지 목표를 넘었으면 그 날의 "(챌린지) n자 쓰기" 할 일을
 * 완료로 바꾼다. 총합을 이미 알면 knownTotal로 넘긴다. 글자수를 나중에 줄여도 완료는 풀지 않는다.
 */
export async function completeChallengeTodos(
  supabase: SupabaseClient,
  userId: string,
  date: string,
  knownTotal?: number
) {
  let total = knownTotal;
  if (total === undefined) {
    const { data } = await supabase
      .from("daily_records")
      .select("chars")
      .eq("user_id", userId)
      .eq("record_date", date)
      .returns<{ chars: number }[]>();
    total = (data ?? []).reduce((sum, r) => sum + r.chars, 0);
  }

  const achieved = (Object.keys(SYSTEM_CHALLENGE_META) as SystemChallengeKind[])
    .filter((kind) => {
      const target = SYSTEM_CHALLENGE_META[kind].dailyTarget;
      return !!target && total >= target;
    })
    .map((kind) => CHALLENGE_TODO_CONTENT[kind]);
  if (!achieved.length) return;

  await supabase
    .from("todos")
    .update({ completed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("for_date", date)
    .in("content", achieved)
    .is("completed_at", null);
}

async function alreadyLoggedToday(
  supabase: SupabaseClient,
  userId: string,
  type: string,
  date: string
) {
  const { startUtc, endUtc } = kstDayRangeUtc(date);
  const { data } = await supabase
    .from("activity_logs")
    .select("id")
    .eq("user_id", userId)
    .eq("type", type)
    .gte("created_at", startUtc)
    .lte("created_at", endUtc)
    .limit(1);
  return (data ?? []).length > 0;
}

/**
 * 오늘 글자수 총합이 1천자/5천자/1만자 문턱을 이번 기록으로 새로 넘겼는지 확인하고,
 * 해당 챌린지 참여자라면 공지 피드용 activity_log를 남긴다.
 */
export async function checkDailyMilestones(
  supabase: SupabaseClient,
  userId: string,
  date: string,
  previousTotal: number,
  newTotal: number
) {
  const checks: { threshold: number; kind: SystemChallengeKind; type: string }[] = [
    { threshold: 1000, kind: "daily1k", type: "milestone_1k" },
    { threshold: 5000, kind: "daily5k", type: "milestone_5k" },
    { threshold: 10000, kind: "daily10k", type: "milestone_10k" },
  ];

  for (const c of checks) {
    if (previousTotal >= c.threshold || newTotal < c.threshold) continue;

    const { data: challenge } = await supabase
      .from("challenges")
      .select("id")
      .eq("kind", c.kind)
      .maybeSingle<{ id: string }>();
    if (!challenge) continue;

    const { data: participant } = await supabase
      .from("challenge_participants")
      .select("id")
      .eq("challenge_id", challenge.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!participant) continue;

    if (await alreadyLoggedToday(supabase, userId, c.type, date)) continue;

    await supabase
      .from("activity_logs")
      .insert({ user_id: userId, room_id: null, type: c.type, amount: newTotal });
  }
}

