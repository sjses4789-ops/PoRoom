-- PoRoom: 기본 챌린지(매일 n자 / 매 달 초단 완고)는 한 번 참여하면 계속 참여 상태를 유지
--
-- 지금까지는 새 주·새 달로 넘어갈 때 참여자를 모두 비워서 매번 다시 참여해야 했다. 이제 기간만 새로 쓰고
-- 참여자는 그대로 둔다. 참여 해제는 챌린지방의 '챌린지 취소' 버튼(본인 행 삭제, 0059 정책)으로 한다.
-- 함수 본문에서 참여자 삭제 한 줄만 뺀 것이라, 권한은 0077 그대로다.

create or replace function public.roll_system_challenge(p_kind text, p_start date, p_end date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  today_kst date := (now() at time zone 'Asia/Seoul')::date;
  ch record;
begin
  if auth.uid() is null then return; end if;
  if p_kind not in ('daily1k', 'daily5k', 'daily10k', 'monthly_draft') then return; end if;
  -- 오늘이 새 기간 안에 있어야 한다(엉뚱한 기간으로 바꾸지 못하게).
  if today_kst < p_start or today_kst > p_end then return; end if;

  select id, end_date into ch from public.challenges where kind = p_kind limit 1;
  if not found then return; end if;
  -- 새 기간이 지금 기간보다 뒤일 때만(이미 갱신됐으면 아무것도 안 한다).
  if ch.end_date is not null and p_end <= ch.end_date then return; end if;

  update public.challenges set start_date = p_start, end_date = p_end where id = ch.id;
end;
$$;

revoke all on function public.roll_system_challenge(text, date, date) from public, anon;
grant execute on function public.roll_system_challenge(text, date, date) to authenticated;

-- ── ROLLBACK ──────────────────────────────────────────────
-- 0077_roll_system_challenge.sql의 create or replace function 부분을 다시 실행하면 된다.
