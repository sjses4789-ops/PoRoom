"use server";

import { redirect } from "next/navigation";
import { err } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import { isRoomTag } from "@/lib/room-tags";
import { checkDailyMilestones, completeChallengeTodos } from "@/lib/system-challenges";
import { resolveJoinNickname } from "@/lib/nickname-join";
import { todayKst, kstDatePlusDays } from "@/lib/time";
import { MANUAL_EDIT_WINDOW_DAYS, MAX_DAILY_TOTAL_CHARS, MAX_MANUAL_DAILY_CHARS } from "@/lib/record-limits";
import { purgeRoomChatImages } from "@/lib/chat-image-purge";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateInviteCode(length = 6) {
  let code = "";
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export type ActionResult = { error: string } | null;

export type RecordVisibility = "shared" | "private" | "free";
export type JoinType = "invite" | "open";
// null(선택 안 함) = 직업 무관 누구나 입장 가능.
export type TargetPosition = "novelist" | "webtoon" | null;

export async function createRoom(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  const name = String(formData.get("name") ?? "").trim();
  const color = String(formData.get("color") ?? "neutral");
  const tags = formData.getAll("tags").map(String).filter(isRoomTag);
  const recordVisibility = String(
    formData.get("recordVisibility") ?? "shared"
  ) as RecordVisibility;
  const joinType = String(formData.get("joinType") ?? "invite") as JoinType;
  const targetPositionRaw = String(formData.get("targetPosition") ?? "");
  const targetPosition: TargetPosition =
    targetPositionRaw === "novelist" || targetPositionRaw === "webtoon" ? targetPositionRaw : null;

  // 입장 전에 고른 이 방의 닉네임(비어 있으면 기본 닉네임).
  const nicknameId = String(formData.get("nicknameId") ?? "") || null;
  const chosen = await resolveJoinNickname(supabase, user.id, nicknameId);
  if (!chosen.ok) return { error: await err("nicknameNotFound") };

  if (!name) return { error: await err("roomNameRequired") };
  if (!["shared", "private", "free"].includes(recordVisibility)) {
    return { error: await err("invalidRecordVisibility") };
  }
  if (!["invite", "open"].includes(joinType)) {
    return { error: await err("invalidJoinType") };
  }

  let roomId: string | null = null;

  for (let attempt = 0; attempt < 5 && !roomId; attempt++) {
    const inviteCode = generateInviteCode();
    const { data: room, error } = await supabase
      .from("rooms")
      .insert({
        name,
        invite_code: inviteCode,
        owner_id: user.id,
        color,
        tags,
        record_visibility: recordVisibility,
        join_type: joinType,
        target_position: targetPosition,
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") continue; // invite_code collision, retry
      return { error: error.message };
    }

    roomId = room.id;
  }

  if (!roomId) {
    return { error: await err("inviteCodeCreateFailed") };
  }

  await supabase
    .from("room_members")
    .insert({ room_id: roomId, user_id: user.id, nickname: chosen.nickname, nickname_set: true });

  await supabase.from("room_event_categories").insert([
    { room_id: roomId, name: "공모전", color: "amber", created_by: user.id },
    { room_id: roomId, name: "출판사 투고", color: "blue", created_by: user.id },
    { room_id: roomId, name: "출간", color: "rose", created_by: user.id },
    { room_id: roomId, name: "기타", color: "neutral", created_by: user.id },
  ]);

  redirect(`/room/${roomId}`);
}

export async function joinRoomByCode(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  const nicknameId = String(formData.get("nicknameId") ?? "") || null;
  const chosen = await resolveJoinNickname(supabase, user.id, nicknameId);
  if (!chosen.ok) return { error: await err("nicknameNotFound") };

  const code = String(formData.get("code") ?? "")
    .trim()
    .toUpperCase();
  if (!code) return { error: await err("inviteCodeRequired") };

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("id,target_position")
    .eq("invite_code", code)
    .maybeSingle<{ id: string; target_position: string | null }>();

  if (roomError) return { error: roomError.message };
  if (!room) return { error: await err("inviteCodeNotFound") };

  const { data: ban } = await supabase
    .from("room_bans")
    .select("room_id")
    .eq("room_id", room.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (ban) return { error: await err("bannedByOwner") };

  if (room.target_position) {
    const { data: profile } = await supabase
      .from("users")
      .select("position")
      .eq("id", user.id)
      .maybeSingle<{ position: string | null }>();
    if (profile?.position !== room.target_position) {
      return {
        error:
          room.target_position === "webtoon"
            ? await err("roomWebtoonOnly")
            : await err("roomNovelistOnly"),
      };
    }
  }

  const { error: joinError } = await supabase
    .from("room_members")
    .insert({ room_id: room.id, user_id: user.id, nickname: chosen.nickname, nickname_set: true });

  if (joinError && joinError.code !== "23505") {
    return { error: joinError.message };
  }

  redirect(`/room/${room.id}`);
}

export async function joinOpenRoom(roomId: string, nicknameId?: string | null) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: room } = await supabase
    .from("rooms")
    .select("id,join_type,target_position")
    .eq("id", roomId)
    .maybeSingle<{ id: string; join_type: JoinType; target_position: string | null }>();

  if (!room || room.join_type !== "open") return;

  const { data: ban } = await supabase
    .from("room_bans")
    .select("room_id")
    .eq("room_id", roomId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (ban) return;

  if (room.target_position) {
    const { data: profile } = await supabase
      .from("users")
      .select("position")
      .eq("id", user.id)
      .maybeSingle<{ position: string | null }>();
    if (profile?.position !== room.target_position) return;
  }

  // 닉네임을 고르지 않은 입장(예: 모바일 앱)은 nickname_set이 false로 남아, 웹 방 페이지에서 고르게 한다.
  const chosen = await resolveJoinNickname(supabase, user.id, nicknameId);
  if (!chosen.ok) return;
  await supabase.from("room_members").insert(
    nicknameId !== undefined
      ? { room_id: roomId, user_id: user.id, nickname: chosen.nickname, nickname_set: true }
      : { room_id: roomId, user_id: user.id }
  );

  redirect(`/room/${roomId}`);
}

export async function leaveRoom(roomId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: room } = await supabase
    .from("rooms")
    .select("owner_id,is_system")
    .eq("id", roomId)
    .maybeSingle<{ owner_id: string; is_system: boolean }>();

  // 내가 마지막 참여자라 방이 사라질 거라면, 방이 있는 동안(참여자일 때만 목록을 볼 수 있다) 채팅 사진 파일을 먼저 지운다.
  if (room && !room.is_system) {
    const { count } = await supabase
      .from("room_members")
      .select("user_id", { count: "exact", head: true })
      .eq("room_id", roomId);
    if (count === 1) await purgeRoomChatImages(supabase, roomId).catch(() => 0);
  }

  await supabase
    .from("room_members")
    .delete()
    .eq("room_id", roomId)
    .eq("user_id", user.id);

  // 마감방/새벽반은 상시방이라 인원이 0이 되어도 삭제하거나 방장을
  // 이전하지 않는다.
  if (room && !room.is_system) {
    const { data: remaining } = await supabase
      .from("room_members")
      .select("user_id")
      .eq("room_id", roomId)
      .returns<{ user_id: string }[]>();

    if (!remaining || remaining.length === 0) {
      await supabase.from("rooms").delete().eq("id", roomId);
    } else if (room.owner_id === user.id) {
      const next = remaining[Math.floor(Math.random() * remaining.length)];
      await supabase
        .from("rooms")
        .update({ owner_id: next.user_id })
        .eq("id", roomId);
    }
  }

  revalidatePath("/main");
}

export async function touchLastSeen(roomId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("room_members")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("room_id", roomId)
    .eq("user_id", user.id);
}

// "상태설정"은 방(room_members)마다 따로 저장한다 — 한 방에서 바꾼 상태가 다른 방에 그대로
// 보이면 어디서 무엇을 하는지 노출되기 때문. 방을 나갔다 들어와도 그 방의 상태는 유지되고,
// 다른 참여자 화면에는 room_members 변경 구독(useLiveMembers)과 5초 폴링으로 전파된다.
export async function setWorkStatus(roomId: string, status: string | null) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("room_members")
    .update({ work_status: status })
    .eq("room_id", roomId)
    .eq("user_id", user.id);
}

export async function updateShareRecords(roomId: string, share: boolean) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("room_members")
    .update({ share_records: share })
    .eq("room_id", roomId)
    .eq("user_id", user.id);

  revalidatePath(`/room/${roomId}`);
}

export async function toggleFavoriteRoom(roomId: string, favorite: boolean) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("room_members")
    .update({ is_favorite: favorite })
    .eq("room_id", roomId)
    .eq("user_id", user.id);

  revalidatePath("/main");
}

export async function recordChars(
  roomId: string,
  delta: number,
  dateOverride?: string
) {
  if (delta === 0) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const date = dateOverride ?? todayKst();

  // 하루 합계 상한 — 사람이 쓸 수 있는 양을 넘는 값은 더 쌓지 않는다(조작·오류 방지).
  if (delta > 0) {
    const { data: dayBefore } = await supabase
      .from("daily_records")
      .select("chars")
      .eq("user_id", user.id)
      .eq("record_date", date)
      .returns<{ chars: number }[]>();
    const totalBefore = (dayBefore ?? []).reduce((sum, r) => sum + r.chars, 0);
    if (totalBefore >= MAX_DAILY_TOTAL_CHARS) return;
    if (totalBefore + delta > MAX_DAILY_TOTAL_CHARS) delta = MAX_DAILY_TOTAL_CHARS - totalBefore;
  }

  const { data: existing } = await supabase
    .from("daily_records")
    .select("id,chars")
    .eq("user_id", user.id)
    .eq("room_id", roomId)
    .eq("record_date", date)
    .maybeSingle<{ id: string; chars: number }>();

  if (existing) {
    await supabase
      .from("daily_records")
      .update({
        chars: existing.chars + delta,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id);
  } else {
    await supabase.from("daily_records").insert({
      user_id: user.id,
      room_id: roomId,
      record_date: date,
      chars: delta,
      focus_minutes: 0,
    });
  }

  await logActivity(roomId, "chars_added", delta);

  // 오늘(모든 방 합산) 글자수가 5천자/1만자 챌린지 문턱을 이번 기록으로
  // 새로 넘겼다면, 참여 중인 챌린지에 성공 공지 피드를 남긴다.
  const { data: dayRows } = await supabase
    .from("daily_records")
    .select("chars")
    .eq("user_id", user.id)
    .eq("record_date", date)
    .returns<{ chars: number }[]>();
  const newTotal = (dayRows ?? []).reduce((sum, r) => sum + r.chars, 0);
  await checkDailyMilestones(supabase, user.id, date, newTotal - delta, newTotal);
  await completeChallengeTodos(supabase, user.id, date, newTotal);

  revalidatePath(`/room/${roomId}`);
  revalidatePath("/main");
}

export type DailyRecordEdit = { date: string; chars: number };

// [방]-기록 탭에서 자신의 지난 글자수 기록을 직접 수정/추가/삭제할 수 있게
// 하는 액션 — recordChars()의 델타 누적과 달리 해당 날짜의 글자수 값을
// 그대로 덮어쓴다. chars가 0 이하면(그리고 그 날짜에 집중/휴식 시간
// 기록도 없으면) 행을 아예 삭제해 표에서 "–"로 보이게 한다.
export async function setDailyChars(roomId: string, date: string, chars: number) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await err("loginRequired") };

  // 직접 고칠 수 있는 날짜(오늘 포함 최근 N일)와 최대 글자수를 제한한다 — 아주 오래된 기록·비현실적인 값은 받지 않는다.
  const today = todayKst();
  const oldest = kstDatePlusDays(-MANUAL_EDIT_WINDOW_DAYS, today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < oldest) {
    return { error: await err("recordDateInvalid", { days: MANUAL_EDIT_WINDOW_DAYS }) };
  }
  const safeChars = Math.max(0, Math.floor(chars) || 0);
  if (safeChars > MAX_MANUAL_DAILY_CHARS) {
    return { error: await err("charsTooHigh", { max: MAX_MANUAL_DAILY_CHARS.toLocaleString() }) };
  }

  const { data: existing } = await supabase
    .from("daily_records")
    .select("id,focus_minutes,break_minutes")
    .eq("user_id", user.id)
    .eq("room_id", roomId)
    .eq("record_date", date)
    .maybeSingle<{ id: string; focus_minutes: number; break_minutes: number }>();

  if (existing) {
    if (safeChars <= 0 && !existing.focus_minutes && !existing.break_minutes) {
      await supabase.from("daily_records").delete().eq("id", existing.id);
    } else {
      await supabase
        .from("daily_records")
        .update({ chars: safeChars, updated_at: new Date().toISOString() })
        .eq("id", existing.id);
    }
  } else if (safeChars > 0) {
    await supabase.from("daily_records").insert({
      user_id: user.id,
      room_id: roomId,
      record_date: date,
      chars: safeChars,
      focus_minutes: 0,
    });
  }

  await completeChallengeTodos(supabase, user.id, date);

  revalidatePath(`/room/${roomId}`);
  revalidatePath("/main");
  revalidatePath("/me");
  return null;
}

export async function recordFocusMinutes(
  roomId: string,
  delta: number,
  dateOverride?: string,
  // 뽀모도로가 돌아가는 동안 매분 호출되는 기록은 false로 보낸다 — true면 호출한 페이지(방 화면)의
  // 서버 데이터를 통째로 다시 불러오기 때문에, 1분마다 방 화면이 무거운 재조회를 하게 된다.
  revalidate = true
) {
  if (delta <= 0) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const date = dateOverride ?? todayKst();
  const { data: existing } = await supabase
    .from("daily_records")
    .select("id,focus_minutes")
    .eq("user_id", user.id)
    .eq("room_id", roomId)
    .eq("record_date", date)
    .maybeSingle<{ id: string; focus_minutes: number }>();

  if (existing) {
    await supabase
      .from("daily_records")
      .update({
        focus_minutes: existing.focus_minutes + delta,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id);
  } else {
    await supabase.from("daily_records").insert({
      user_id: user.id,
      room_id: roomId,
      record_date: date,
      chars: 0,
      focus_minutes: delta,
    });
  }

  await logActivity(roomId, "focus_recorded", delta);

  if (revalidate) {
    revalidatePath(`/room/${roomId}`);
    revalidatePath("/main");
  }
}

// recordFocusMinutes와 동일한 방식으로 휴식 분을 하루 단위로 누적한다 —
// [개인] 페이지의 뽀모도로 통계(누적 휴식시간)에서 사용.
export async function recordBreakMinutes(
  roomId: string,
  delta: number,
  dateOverride?: string
) {
  if (delta <= 0) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const date = dateOverride ?? todayKst();
  const { data: existing } = await supabase
    .from("daily_records")
    .select("id,break_minutes")
    .eq("user_id", user.id)
    .eq("room_id", roomId)
    .eq("record_date", date)
    .maybeSingle<{ id: string; break_minutes: number }>();

  if (existing) {
    await supabase
      .from("daily_records")
      .update({
        break_minutes: existing.break_minutes + delta,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id);
  } else {
    await supabase.from("daily_records").insert({
      user_id: user.id,
      room_id: roomId,
      record_date: date,
      chars: 0,
      break_minutes: delta,
    });
  }
}
