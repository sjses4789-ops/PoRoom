import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/paginate";
import { computeChallengeScoreByUser } from "@/lib/challenge-rankings";
import { kstDayRangeUtc } from "@/lib/time";

// 연말 인사 팝업 아래에 보여 주는 "올해의 발자취" — 2026년 1년 치 합계와 전체 회원 중 순위.
const YEAR_START = "2026-01-01";
const YEAR_END = "2026-12-31";

export type RankedValue = { value: number; rank: number | null; total: number };
export type YearRecap = {
  chars: RankedValue;
  focusMinutes: RankedValue;
  siteSeconds: number;
  recordedDays: number;
  challengeScore: RankedValue;
  typingCpm: RankedValue;
};

// 기록이 있는(0보다 큰) 사람들 사이의 순위. 동점은 같은 순위.
function rankOf(totals: Map<string, number>, userId: string): RankedValue {
  const value = totals.get(userId) ?? 0;
  let total = 0;
  let higher = 0;
  for (const v of totals.values()) {
    if (v <= 0) continue;
    total++;
    if (v > value) higher++;
  }
  return { value, rank: value > 0 ? higher + 1 : null, total };
}

export async function loadYearRecap(supabase: SupabaseClient, userId: string): Promise<YearRecap> {
  const startUtc = kstDayRangeUtc(YEAR_START).startUtc;
  const endUtc = kstDayRangeUtc(YEAR_END).endUtc;

  type Rec = { user_id: string; record_date: string; chars: number; focus_minutes: number };
  const [records, siteRows, milestoneLogs, typingRows, { data: adminEvents }] = await Promise.all([
    fetchAllPages<Rec>((from, to) =>
      supabase
        .from("daily_records")
        .select("user_id,record_date,chars,focus_minutes")
        .gte("record_date", YEAR_START)
        .lte("record_date", YEAR_END)
        .order("id")
        .range(from, to)
        .returns<Rec[]>()
    ),
    fetchAllPages<{ seconds: number }>((from, to) =>
      supabase
        .from("site_time_logs")
        .select("seconds")
        .eq("user_id", userId)
        .gte("record_date", YEAR_START)
        .lte("record_date", YEAR_END)
        .order("record_date")
        .range(from, to)
        .returns<{ seconds: number }[]>()
    ),
    fetchAllPages<{ user_id: string; type: string }>((from, to) =>
      supabase
        .from("activity_logs")
        .select("user_id,type")
        .in("type", ["milestone_1k", "milestone_5k", "milestone_10k", "draft_done"])
        .gte("created_at", startUtc)
        .lte("created_at", endUtc)
        .order("id")
        .range(from, to)
        .returns<{ user_id: string; type: string }[]>()
    ),
    fetchAllPages<{ user_id: string; cpm: number }>((from, to) =>
      supabase
        .from("typing_scores")
        .select("user_id,cpm")
        .gte("created_at", startUtc)
        .lte("created_at", endUtc)
        .order("id")
        .range(from, to)
        .returns<{ user_id: string; cpm: number }[]>()
    ),
    supabase
      .from("challenges")
      .select("id,start_date,end_date")
      .eq("is_admin_event", true)
      .eq("metric", "achievement")
      .returns<{ id: string; start_date: string | null; end_date: string | null }[]>(),
  ]);

  const eventIds = (adminEvents ?? [])
    .filter((c) => (!c.start_date || c.start_date <= YEAR_END) && (!c.end_date || c.end_date >= YEAR_START))
    .map((c) => c.id);
  const { data: achievedRows } = eventIds.length
    ? await supabase
        .from("challenge_participants")
        .select("user_id")
        .in("challenge_id", eventIds)
        .eq("achieved", true)
        .returns<{ user_id: string | null }[]>()
    : { data: [] as { user_id: string | null }[] };

  const chars = new Map<string, number>();
  const focus = new Map<string, number>();
  const myDays = new Set<string>();
  for (const r of records) {
    chars.set(r.user_id, (chars.get(r.user_id) ?? 0) + r.chars);
    focus.set(r.user_id, (focus.get(r.user_id) ?? 0) + r.focus_minutes);
    if (r.user_id === userId && (r.chars > 0 || r.focus_minutes > 0)) myDays.add(r.record_date);
  }
  const typing = new Map<string, number>();
  for (const r of typingRows) typing.set(r.user_id, Math.max(typing.get(r.user_id) ?? 0, r.cpm));

  return {
    chars: rankOf(chars, userId),
    focusMinutes: rankOf(focus, userId),
    siteSeconds: siteRows.reduce((sum, r) => sum + r.seconds, 0),
    recordedDays: myDays.size,
    challengeScore: rankOf(computeChallengeScoreByUser(milestoneLogs, achievedRows ?? []), userId),
    typingCpm: rankOf(typing, userId),
  };
}
