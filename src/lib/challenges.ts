"use server";

import { redirect } from "next/navigation";
import { err } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/rooms";
import { ensureChallengeTodos, ensureSystemChallenge, type SystemChallengeKind, removeChallengeTodo } from "@/lib/system-challenges";
import { todayKst, kstDatePlusDays } from "@/lib/time";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateInviteCode(length = 6) {
  let code = "";
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export type ChallengeMetric = "chars" | "minutes";
export type ChallengeVisibility = "open" | "private";
export type ChallengeStartMode = "manual" | "full";
// null(누구나) = 직업 무관 참여 가능 — chars 기준(글자수/컷수)은 단위가
// 갈리므로 특정 직업으로 좁혀야 하고, minutes(집중 시간) 기준일 때만
// 누구나로 둘 수 있다.
export type ChallengeTargetPosition = "novelist" | "webtoon" | null;

export async function createChallenge(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  const title = String(formData.get("title") ?? "").trim();
  const metric = String(formData.get("metric") ?? "chars") as ChallengeMetric;
  const visibility = String(
    formData.get("visibility") ?? "open"
  ) as ChallengeVisibility;
  const durationDays = Number(formData.get("durationDays") ?? 7);
  const color = String(formData.get("color") ?? "").trim() || null;
  const capacityRaw = String(formData.get("capacity") ?? "").trim();
  const capacity = capacityRaw ? Number(capacityRaw) : null;
  const startModeRaw = String(formData.get("startMode") ?? "manual") as ChallengeStartMode;
  const targetPositionRaw = String(formData.get("targetPosition") ?? "");
  const targetPosition: ChallengeTargetPosition =
    targetPositionRaw === "novelist" || targetPositionRaw === "webtoon" ? targetPositionRaw : null;

  if (!title) return { error: await err("duelNameRequired") };
  if (!["chars", "minutes"].includes(metric)) {
    return { error: await err("invalidMetric") };
  }
  // 글자수/컷수는 직업마다 단위가 다르므로, 누구나(대상 제한 없음)로
  // 두려면 반드시 집중 시간 기준이어야 한다.
  if (metric === "chars" && targetPosition === null) {
    return { error: await err("duelPositionRequired") };
  }
  if (!["open", "private"].includes(visibility)) {
    return { error: await err("invalidVisibility") };
  }
  if (!Number.isFinite(durationDays) || durationDays < 1) {
    return { error: await err("duelPeriodRequired") };
  }
  if (capacity !== null && (!Number.isFinite(capacity) || capacity < 2)) {
    return { error: await err("minTwoPeople") };
  }
  if (!["manual", "full"].includes(startModeRaw)) {
    return { error: await err("invalidStart") };
  }
  // 정원이 무제한이면 "다 찼을 때"라는 기준 자체가 없으므로 무조건 수동
  // 시작으로 취급한다.
  const startMode: ChallengeStartMode = capacity === null ? "manual" : startModeRaw;

  let challengeId: string | null = null;
  const wantsCode = visibility === "private";

  // 대결은 만들자마자 시작하지 않는다 — 참여자가 모인 뒤 방장이 직접
  // "시작"을 눌러야 그 시점부터 duration_days만큼의 기간이 계산된다
  // (startChallenge 참고). 그래서 start_date/end_date는 아직 비워둔다.
  for (let attempt = 0; attempt < 5 && !challengeId; attempt++) {
    const { data: challenge, error } = await supabase
      .from("challenges")
      .insert({
        title,
        type: "user",
        metric,
        visibility,
        invite_code: wantsCode ? generateInviteCode() : null,
        duration_days: durationDays,
        color,
        capacity,
        start_mode: startMode,
        target_position: targetPosition,
        created_by: user.id,
      })
      .select("id")
      .single();

    if (error) {
      if (wantsCode && error.code === "23505") continue; // code collision, retry
      return { error: error.message };
    }
    challengeId = challenge.id;
  }

  if (!challengeId) {
    return { error: await err("duelCreateFailed") };
  }

  await supabase
    .from("challenge_participants")
    .insert({ challenge_id: challengeId, user_id: user.id });

  revalidatePath("/compete");
  redirect("/compete");
}

export type JoinChallengeResult = { error: string } | { ok: true };

// 방장이 "인원이 다 찼을 때" 모드를 골랐다면, 정원이 채워지는 순간
// 참여자가 직접 "시작" 버튼을 누르지 않아도 자동으로 시작 처리한다.
// startChallenge와 동일한 시작일/종료일 계산을 공유한다.
async function autoStartIfFull(
  supabase: Awaited<ReturnType<typeof createClient>>,
  challenge: {
    id: string;
    kind: string | null;
    capacity: number | null;
    started_at: string | null;
    start_mode: string;
    duration_days: number;
  }
) {
  if (
    challenge.kind ||
    challenge.started_at ||
    challenge.start_mode !== "full" ||
    challenge.capacity == null
  ) {
    return;
  }

  const { count } = await supabase
    .from("challenge_participants")
    .select("*", { count: "exact", head: true })
    .eq("challenge_id", challenge.id);
  if ((count ?? 0) < challenge.capacity) return;

  const startDate = todayKst();
  const endDate = kstDatePlusDays(challenge.duration_days - 1, startDate);
  await supabase
    .from("challenges")
    .update({ start_date: startDate, end_date: endDate, started_at: new Date().toISOString() })
    .eq("id", challenge.id);
}

export async function joinChallenge(challengeId: string): Promise<JoinChallengeResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  const { data: challenge } = await supabase
    .from("challenges")
    .select("id,end_date,kind,capacity,started_at,start_mode,duration_days,target_position")
    .eq("id", challengeId)
    .maybeSingle<{
      id: string;
      end_date: string | null;
      kind: string | null;
      capacity: number | null;
      started_at: string | null;
      start_mode: string;
      duration_days: number;
      target_position: string | null;
    }>();

  if (!challenge) return { error: await err("duelNotFound") };

  const today = todayKst();
  if (challenge.end_date && today > challenge.end_date) {
    // 매일/매달 챌린지는 새 주·달이 되면 기간을 새로 써야 하는데, 갱신이 아직 안 됐을 수 있다 — 여기서 갱신하고 다시 확인한다.
    if (challenge.kind) {
      await ensureSystemChallenge(supabase, challenge.kind as SystemChallengeKind, user.id);
      const { data: refreshed } = await supabase
        .from("challenges")
        .select("end_date")
        .eq("id", challengeId)
        .maybeSingle<{ end_date: string | null }>();
      if (!refreshed?.end_date || today <= refreshed.end_date) challenge.end_date = refreshed?.end_date ?? null;
    }
    if (challenge.end_date && today > challenge.end_date) {
      return { error: await err("duelEnded") };
    }
  }

  if (challenge.target_position) {
    const { data: profile } = await supabase
      .from("users")
      .select("position")
      .eq("id", user.id)
      .maybeSingle<{ position: string | null }>();
    if (profile?.position !== challenge.target_position) {
      return {
        error:
          challenge.target_position === "webtoon"
            ? await err("duelWebtoonOnly")
            : await err("duelNovelistOnly"),
      };
    }
  }

  // 챌린지(kind가 있는 시스템 챌린지)는 정원 제한이 없다. 1:1형 대결은
  // 방장이 설정한 capacity가 있을 때만 그 인원으로 막는다.
  if (!challenge.kind && challenge.capacity != null) {
    const { count } = await supabase
      .from("challenge_participants")
      .select("*", { count: "exact", head: true })
      .eq("challenge_id", challengeId);
    if ((count ?? 0) >= challenge.capacity) {
      return { error: await err("capacityFull", { count: challenge.capacity ?? 0 }) };
    }
  }

  const { error } = await supabase
    .from("challenge_participants")
    .insert({ challenge_id: challengeId, user_id: user.id });

  if (error && error.code !== "23505") return { error: error.message };

  if (challenge.kind) {
    await ensureChallengeTodos(supabase, user.id);
    revalidatePath("/main");
  } else {
    await autoStartIfFull(supabase, challenge);
  }

  revalidatePath(`/compete/${challengeId}`);
  revalidatePath("/compete");
  return { ok: true };
}

export async function joinChallengeByCode(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  const code = String(formData.get("code") ?? "")
    .trim()
    .toUpperCase();
  if (!code) return { error: await err("inviteCodeRequired") };

  const { data: challenge, error } = await supabase
    .from("challenges")
    .select("id,end_date,kind,capacity,started_at,start_mode,duration_days,target_position")
    .eq("invite_code", code)
    .maybeSingle<{
      id: string;
      end_date: string | null;
      kind: string | null;
      capacity: number | null;
      started_at: string | null;
      start_mode: string;
      duration_days: number;
      target_position: string | null;
    }>();

  if (error) return { error: error.message };
  if (!challenge) return { error: await err("inviteCodeNotFound") };

  const today = todayKst();
  if (challenge.end_date && today > challenge.end_date) {
    return { error: await err("duelEnded") };
  }

  if (challenge.target_position) {
    const { data: profile } = await supabase
      .from("users")
      .select("position")
      .eq("id", user.id)
      .maybeSingle<{ position: string | null }>();
    if (profile?.position !== challenge.target_position) {
      return {
        error:
          challenge.target_position === "webtoon"
            ? await err("duelWebtoonOnly")
            : await err("duelNovelistOnly"),
      };
    }
  }

  if (challenge.capacity != null) {
    const { count } = await supabase
      .from("challenge_participants")
      .select("*", { count: "exact", head: true })
      .eq("challenge_id", challenge.id);
    if ((count ?? 0) >= challenge.capacity) {
      return { error: await err("capacityFull", { count: challenge.capacity ?? 0 }) };
    }
  }

  const { error: joinError } = await supabase
    .from("challenge_participants")
    .insert({ challenge_id: challenge.id, user_id: user.id });

  if (joinError && joinError.code !== "23505") {
    return { error: joinError.message };
  }

  await autoStartIfFull(supabase, challenge);

  revalidatePath(`/compete/${challenge.id}`);
  revalidatePath("/compete");
  redirect("/compete");
}

// 방장이 직접 눌러야 그 순간부터 duration_days만큼의 기간이 확정된다 —
// 참여자가 모이기 전까지는 대결이 진행되지 않는다.
export async function startChallenge(challengeId: string): Promise<JoinChallengeResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  const { data: challenge } = await supabase
    .from("challenges")
    .select("id,created_by,kind,started_at,duration_days")
    .eq("id", challengeId)
    .maybeSingle<{
      id: string;
      created_by: string;
      kind: string | null;
      started_at: string | null;
      duration_days: number;
    }>();

  if (!challenge) return { error: await err("duelNotFound") };
  if (challenge.created_by !== user.id) return { error: await err("noPermission") };
  if (challenge.kind) return { error: await err("systemChallengeManaged") };
  if (challenge.started_at) return { error: await err("alreadyStarted") };

  const { count } = await supabase
    .from("challenge_participants")
    .select("*", { count: "exact", head: true })
    .eq("challenge_id", challengeId);
  if ((count ?? 0) < 2) {
    return { error: await err("needTwoParticipants") };
  }

  const startDate = todayKst();
  const endDate = kstDatePlusDays(challenge.duration_days - 1, startDate);

  const { error } = await supabase
    .from("challenges")
    .update({ start_date: startDate, end_date: endDate, started_at: new Date().toISOString() })
    .eq("id", challengeId);
  if (error) return { error: error.message };

  revalidatePath(`/compete/${challengeId}`);
  revalidatePath("/compete");
  return { ok: true };
}

// 참여자가 대결/챌린지를 중도 포기(탈퇴)한다. 방장이었어도 그냥 참여자
// 목록에서 빠질 뿐 — 대결/챌린지 자체는 다른 참여자를 위해 그대로 남는다.
// 참여 중 쌓인 daily_records 등 개인 기록은 challenge_id를 참조하지
// 않으므로 전혀 영향받지 않는다.
export async function leaveChallenge(challengeId: string): Promise<JoinChallengeResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  const { error } = await supabase
    .from("challenge_participants")
    .delete()
    .eq("challenge_id", challengeId)
    .eq("user_id", user.id);
  if (error) return { error: error.message };

  const { data: challenge } = await supabase
    .from("challenges")
    .select("kind")
    .eq("id", challengeId)
    .maybeSingle<{ kind: SystemChallengeKind | null }>();
  if (challenge?.kind) {
    await removeChallengeTodo(supabase, user.id, challenge.kind);
    revalidatePath("/main");
    revalidatePath("/me");
  }

  revalidatePath(`/compete/${challengeId}`);
  revalidatePath("/compete");
  return { ok: true };
}

export type ChallengeSettingsUpdate = {
  title?: string;
  color?: string | null;
  capacity?: number | null;
  durationDays?: number;
};

// 대결 이름/색상/인원/기간 수정 — 방장만 가능(RLS로도 강제됨). 이미
// 시작된 대결의 기간을 바꾸면 종료일도 새 기간에 맞춰 다시 계산한다.
export async function updateChallengeSettings(
  challengeId: string,
  updates: ChallengeSettingsUpdate
): Promise<JoinChallengeResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  const { data: challenge } = await supabase
    .from("challenges")
    .select("id,created_by,started_at,start_date,start_mode")
    .eq("id", challengeId)
    .maybeSingle<{
      id: string;
      created_by: string;
      started_at: string | null;
      start_date: string | null;
      start_mode: string;
    }>();

  if (!challenge) return { error: await err("duelNotFound") };
  if (challenge.created_by !== user.id) return { error: await err("noPermission") };

  const patch: Record<string, unknown> = {};

  if (updates.title !== undefined) {
    const title = updates.title.trim();
    if (!title) return { error: await err("duelNameRequired") };
    patch.title = title;
  }
  if (updates.color !== undefined) patch.color = updates.color;
  if (updates.capacity !== undefined) {
    if (updates.capacity !== null && updates.capacity < 2) {
      return { error: await err("minTwoPeople") };
    }
    patch.capacity = updates.capacity;
    // 인원 제한을 무제한으로 풀면 "다 찼을 때 시작" 기준 자체가 사라지므로
    // 수동 시작으로 되돌린다.
    if (updates.capacity === null && challenge.start_mode === "full") {
      patch.start_mode = "manual";
    }
  }
  if (updates.durationDays !== undefined) {
    if (!Number.isFinite(updates.durationDays) || updates.durationDays < 1) {
      return { error: await err("duelPeriodRequired") };
    }
    patch.duration_days = updates.durationDays;
    if (challenge.started_at && challenge.start_date) {
      patch.end_date = kstDatePlusDays(updates.durationDays - 1, challenge.start_date);
    }
  }

  const { error } = await supabase.from("challenges").update(patch).eq("id", challengeId);
  if (error) return { error: error.message };

  revalidatePath(`/compete/${challengeId}`);
  revalidatePath("/compete");
  return { ok: true };
}
