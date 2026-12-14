-- PoRoom: 매일/매달 챌린지의 기간 갱신(주·월 경계)을 누구나 할 수 있게
--
-- 문제: "매일 n자 쓰기" 같은 반복 챌린지는 한 줄짜리 행을 매주(초단 완고는 매달) 새 기간으로 고쳐 쓰는데, challenges의
-- 수정 정책이 "만든 사람만"이라 그 행을 처음 만든 계정이 접속하지 않으면 다른 사람이 갱신을 시도해도 0건으로 조용히
-- 실패했다. 그래서 새 주가 시작돼도 기간이 지난 주에 머물러 "이미 종료된 챌린지"로 입장이 막혔다.
--
-- roll_system_challenge(kind, start, end): 오늘(한국 시간)이 새 기간 안에 있고 새 기간이 지금 기간보다 뒤일 때만, 그 종류의
-- 챌린지 기간을 새로 쓰고 지난 기간 참여자를 비운다(새 기간엔 다시 참여). 로그인한 누구나 부를 수 있다.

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
  delete from public.challenge_participants where challenge_id = ch.id;
end;
$$;

revoke all on function public.roll_system_challenge(text, date, date) from public, anon;
grant execute on function public.roll_system_challenge(text, date, date) to authenticated;

-- 이미 기간이 지난 채로 멈춰 있는 챌린지를 지금 한 번 갱신한다(접속자가 없어도 바로 풀리도록).
do $$
declare
  today_kst date := (now() at time zone 'Asia/Seoul')::date;
  monday date := today_kst - ((extract(isodow from today_kst)::int) - 1);
  month_start date := date_trunc('month', today_kst)::date;
  month_end date := (date_trunc('month', today_kst) + interval '1 month - 1 day')::date;
  k text;
begin
  foreach k in array array['daily1k', 'daily5k', 'daily10k'] loop
    if exists (select 1 from public.challenges where kind = k and (end_date is null or end_date < monday)) then
      update public.challenges set start_date = monday, end_date = monday + 6 where kind = k;
      delete from public.challenge_participants where challenge_id in (select id from public.challenges where kind = k);
    end if;
  end loop;
  if exists (select 1 from public.challenges where kind = 'monthly_draft' and (end_date is null or end_date < month_start)) then
    update public.challenges set start_date = month_start, end_date = month_end where kind = 'monthly_draft';
    delete from public.challenge_participants where challenge_id in (select id from public.challenges where kind = 'monthly_draft');
  end if;
end $$;

-- ── ROLLBACK ──────────────────────────────────────────────
-- drop function if exists public.roll_system_challenge(text, date, date);
