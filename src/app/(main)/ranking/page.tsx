import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import RankingTabs, { type RankingRecord } from "./ranking-tabs";
import { WinLossRanking, type WinLossRow } from "./win-loss-ranking";
import { ChallengeRanking, type ChallengeRankingRow } from "./challenge-ranking";
import { TypingRanking, type TypingRankingRow } from "./typing-ranking";
import { todayKst, kstDayRangeUtc } from "@/lib/time";
import { fetchAllPages } from "@/lib/paginate";
import { getDemoData, shouldShowDemoData, withoutDemoIds } from "@/lib/demo-data";
import { PageAdRail } from "@/components/page-ad-rail";
import {
  computeWinLossByUser,
  computeChallengeScoreByUser,
  type UserChallengeRow,
} from "@/lib/challenge-rankings";

type DailyRecordRow = {
  room_id: string | null;
  user_id: string;
  record_date: string;
  chars: number;
  focus_minutes: number;
};
type RoomRow = { id: string; name: string; target_position: string | null };
type UserRow = { id: string; name: string | null; position: string | null };

// 직업(웹소설/웹툰) 전환은 클라이언트가 이 목록을 걸러서 다시 순위를 매긴다. 서버에서 20명만
// 남기면 한쪽 직업의 기록이 다른 직업 상위권에 밀려 통째로 사라지므로 넉넉히 둔다.
const RANKING_ROW_CAP = 300;

type ParticipantRow = { challenge_id: string; user_id: string | null };

// PostgREST는 한 번에 최대 1000행까지만 돌려준다. 기록이 쌓이면 오래된 달의 기록이 조용히
// 잘려 나가 지난 대결의 승패가 바뀌므로, 페이지 단위로 끝까지 읽는다.
async function fetchAllDailyRecords(supabase: Awaited<ReturnType<typeof createClient>>) {
  const PAGE = 1000;
  const all: DailyRecordRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("daily_records")
      .select("room_id,user_id,record_date,chars,focus_minutes")
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<DailyRecordRow[]>();
    if (error || !data) return { data: all.length ? all : null };
    all.push(...data);
    if (data.length < PAGE) break;
  }
  return { data: all };
}

export default async function RankingPage() {
  const t = await getTranslations("ranking.page");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [
    { data: realDailyRecords },
    { data: realRooms },
    { data: realUsers },
    { data: realUserChallenges },
    { data: realMilestoneLogs },
    { data: adminAchievementChallenges },
    { data: realTypingScoreRows },
  ] = await Promise.all([
    fetchAllDailyRecords(supabase),
    supabase.from("rooms").select("id,name,target_position").returns<RoomRow[]>(),
    // email은 여기서 같이 안 가져온다 — anon(비로그인) 롤은 email 컬럼
    // 권한이 없어서 같이 요청하면 쿼리 전체가 실패한다.
    supabase.from("users").select("id,name,position").returns<UserRow[]>(),
    // 대결 승패 랭킹: 종료된 개인 간(1:1 이상) 대결에서 기간 내 값이 가장
    // 높은 참가자가 승, 나를 포함해 공동 1위면 무, 그 외엔 패 — 이걸 볼 수
    // 있는 모든 대결(RLS상 공개방이거나 내가 참여한 대결)에 대해 집계한다.
    // kind가 있는 건 매일 5천자 등 참여자가 수십 명씩 몰리는 시스템
    // 챌린지라 type='user'를 같이 쓰더라도(1:1 대결과 구분이 안 되면)
    // 주/월 경계가 막 지나 갱신되기 직전 그 다인원 챌린지가 통째로 "대결"
    // 취급되어 승패 집계가 오염된다 — 반드시 제외해야 한다.
    supabase
      .from("challenges")
      .select("id,metric,start_date,end_date")
      .eq("type", "user")
      .is("kind", null)
      .returns<UserChallengeRow[]>(),
    // 챌린지 랭킹: 매일 1천자·5천자·1만자·초단 완고 성공(milestone_1k/milestone_5k/
    // milestone_10k/draft_done) 횟수를 종류 구분 없이 동일하게 합산해서
    // 집계한다. 위 조회들과 서로 무관해서 같은 배치로 함께 보낸다.
    supabase
      .from("activity_logs")
      .select("user_id,type")
      .in("type", ["milestone_1k", "milestone_5k", "milestone_10k", "draft_done"])
      .returns<{ user_id: string; type: string }[]>(),
    // 관리자가 만든 "달성 여부" 임시 이벤트는 마일스톤 로그 대신
    // challenge_participants.achieved 자가 신고로 성공 여부를 판단한다 —
    // 이 조회 자체는 위 배치와 서로 무관하므로 같이 보낸다.
    supabase
      .from("challenges")
      .select("id")
      .eq("is_admin_event", true)
      .eq("metric", "achievement")
      .returns<{ id: string }[]>(),
    // 타자 기록은 문장을 완주할 때마다 한 줄씩 쌓여 1000행을 넘을 수 있어서 끝까지 나눠 읽는다(월별 순위에 날짜가 필요하다).
    fetchAllPages<{ user_id: string; cpm: number; created_at: string }>((from, to) =>
      supabase
        .from("typing_scores")
        .select("user_id,cpm,created_at")
        .order("created_at")
        .order("id")
        .range(from, to)
        .returns<{ user_id: string; cpm: number; created_at: string }[]>()
    ).then((data) => ({ data })),
  ]);

  // 심사 기간 비로그인 방문자에게는 실제 집계 뒤에 예시 사용자/기록/대결을
  // 덧붙여서 랭킹 판이 채워져 보이게 한다(DB에는 아무것도 쓰지 않는다 —
  // src/lib/demo-data.ts 참고). 집계 로직은 실제 데이터와 동일하게 돈다.
  const demo = shouldShowDemoData(user) ? getDemoData() : null;
  const dailyRecords: DailyRecordRow[] = [...(realDailyRecords ?? []), ...(demo?.records ?? [])];
  const rooms: RoomRow[] = [...(realRooms ?? []), ...(demo?.rooms ?? [])];
  const users: UserRow[] = [...(realUsers ?? []), ...(demo?.users ?? [])];
  const userChallenges: UserChallengeRow[] = [
    ...(realUserChallenges ?? []),
    ...(demo?.challenges ?? []).filter(
      (c): c is typeof c & { start_date: string; end_date: string } =>
        c.start_date !== null && c.end_date !== null
    ),
  ];
  const milestoneLogs = [...(realMilestoneLogs ?? []), ...(demo?.milestoneLogs ?? [])];
  const typingScoreRows = [...(realTypingScoreRows ?? []), ...(demo?.typingScores ?? [])];

  const adminAchievementIds = (adminAchievementChallenges ?? []).map((c) => c.id);
  const { data: adminAchievedRows } = adminAchievementIds.length
    ? await supabase
        .from("challenge_participants")
        .select("user_id")
        .in("challenge_id", adminAchievementIds)
        .eq("achieved", true)
        .returns<{ user_id: string | null }[]>()
    : { data: [] as { user_id: string | null }[] };

  const roomNames: Record<string, string> = {};
  // 방 기준 랭킹을 웹소설/웹툰으로 전환할 때, 방 자체가 어느 직업
  // 대상으로 설정돼 있는지(또는 '누구나')로 어느 방이 보일지 정한다.
  const roomTargetPositions: Record<string, "novelist" | "webtoon" | null> = {};
  for (const r of rooms) {
    roomNames[r.id] = r.name;
    roomTargetPositions[r.id] =
      r.target_position === "novelist" || r.target_position === "webtoon" ? r.target_position : null;
  }
  const userNames: Record<string, string> = {};
  const userPositions: Record<string, "novelist" | "webtoon"> = {};
  for (const u of users) {
    userNames[u.id] = u.name || t("unknownUser");
    userPositions[u.id] = u.position === "webtoon" ? "webtoon" : "novelist";
  }
  // 애드센스 심사 기간 동안 비로그인 방문자도 랭킹을 볼 수 있게 열어뒀다
  // — 게스트는 "내 위치" 강조 없이 그냥 전체 랭킹만 보게 된다.
  const selfId = user?.id ?? null;
  const selfPosition = selfId ? (userPositions[selfId] ?? "novelist") : "novelist";

  const records: RankingRecord[] = dailyRecords.map((r) => ({
    roomId: r.room_id,
    userId: r.user_id,
    date: r.record_date,
    chars: r.chars,
    minutes: r.focus_minutes,
  }));

  const today = todayKst();

  const completedChallenges = userChallenges.filter((c) => c.end_date < today);
  const completedIds = completedChallenges.map((c) => c.id);
  // 예시 대결 id는 uuid가 아니라서 DB 조회에서 빼고, 예시 참가자는 따로 붙인다.
  const realCompletedIds = withoutDemoIds(completedIds);

  const { data: realChallengeParticipants } = realCompletedIds.length
    ? await supabase
        .from("challenge_participants")
        .select("challenge_id,user_id")
        .in("challenge_id", realCompletedIds)
        .returns<ParticipantRow[]>()
    : { data: [] as ParticipantRow[] };
  const challengeParticipants: ParticipantRow[] = [
    ...(realChallengeParticipants ?? []),
    ...(demo?.challengeParticipants ?? []).filter((p) => completedIds.includes(p.challenge_id)),
  ];

  const winLossByUser = computeWinLossByUser(
    completedChallenges,
    challengeParticipants,
    dailyRecords
  );

  const winLossRows: WinLossRow[] = Array.from(winLossByUser.entries())
    .map(([userId, rec]) => ({ userId, name: userNames[userId] ?? t("unknownUser"), ...rec }))
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses)
    .slice(0, RANKING_ROW_CAP)
    .map((r, i) => ({ rank: i + 1, ...r }));

  const challengeScoreByUser = computeChallengeScoreByUser(
    milestoneLogs,
    adminAchievedRows ?? []
  );

  const challengeRankingRows: ChallengeRankingRow[] = Array.from(
    challengeScoreByUser.entries()
  )
    .map(([userId, score]) => ({
      userId,
      name: userNames[userId] ?? t("unknownUser"),
      score,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, RANKING_ROW_CAP)
    .map((r, i) => ({ rank: i + 1, ...r }));

  // 타자 순위 — 총합(전체 기간 최고 속도)과 월별(이번 달 안의 최고 속도) 두 가지. 날짜가 없는 예시 기록은 이번 달로 본다.
  const monthStartUtc = kstDayRangeUtc(`${today.slice(0, 7)}-01`).startUtc;
  const buildTypingRows = (since: string | null): TypingRankingRow[] => {
    const best = new Map<string, number>();
    for (const r of typingScoreRows) {
      const createdAt = "created_at" in r ? (r as { created_at: string }).created_at : null;
      if (since && createdAt && createdAt < since) continue;
      best.set(r.user_id, Math.max(best.get(r.user_id) ?? 0, r.cpm));
    }
    return Array.from(best.entries())
      .map(([userId, cpm]) => ({ userId, name: userNames[userId] ?? t("unknownUser"), cpm }))
      .sort((a, b) => b.cpm - a.cpm)
      .slice(0, RANKING_ROW_CAP)
      .map((r, i) => ({ rank: i + 1, ...r }));
  };
  const typingRankingRows = buildTypingRows(null);
  const typingMonthRows = buildTypingRows(monthStartUtc);

  return (
    <PageAdRail>
    <div className="flex flex-col gap-10 pb-14">
      <h1 className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-white">
        {t("title")}
      </h1>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-sm border border-neutral-400 p-4 dark:border-neutral-600">
          <RankingTabs
            records={records}
            roomNames={roomNames}
            userNames={userNames}
            userPositions={userPositions}
            roomTargetPositions={roomTargetPositions}
            defaultPosition={selfPosition}
            today={today}
            selfId={selfId ?? ""}
          />
        </div>
        <div className="overflow-hidden rounded-sm border border-neutral-400 p-4 dark:border-neutral-600">
          <WinLossRanking
            rows={winLossRows}
            userPositions={userPositions}
            defaultPosition={selfPosition}
          />
        </div>
        <div className="overflow-hidden rounded-sm border border-neutral-400 p-4 dark:border-neutral-600">
          <ChallengeRanking
            rows={challengeRankingRows}
            userPositions={userPositions}
            defaultPosition={selfPosition}
          />
        </div>
        <div className="overflow-hidden rounded-sm border border-neutral-400 p-4 dark:border-neutral-600">
          <TypingRanking
            rows={typingRankingRows}
            monthRows={typingMonthRows}
            userPositions={userPositions}
            defaultPosition={selfPosition}
          />
        </div>
      </div>
    </div>
    </PageAdRail>
  );
}
