-- PoRoom: 전체 공지 알림
--
-- 알림(벨)에 'announcement' 종류를 더하고, 모든 가입자의 알림창에 공지를 넣는 함수를 만든다.
-- 보내는 화면이나 API는 만들지 않는다 — 이 함수는 Supabase SQL Editor(관리자)에서만 실행할 수 있다.
-- 같은 p_key로는 한 사람에게 한 번만 들어가므로, 이 파일을 다시 실행해도 두 번 가지 않는다.
--
-- ⚠ 웹 배포가 끝난 뒤에 실행한다.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('whisper', 'report_resolved', 'challenge_result', 'weekly_report', 'announcement'));

create or replace function public.send_announcement(p_key text, p_title text, p_body text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  sent integer;
begin
  insert into public.notifications (user_id, kind, ref, params)
  select id, 'announcement', p_key, jsonb_build_object('title', p_title, 'body', p_body)
  from public.users
  on conflict (user_id, kind, ref) where ref is not null do nothing;
  get diagnostics sent = row_count;
  return sent;
end;
$$;

revoke all on function public.send_announcement(text, text, text) from public, anon, authenticated;

-- ── 첫 공지(2026-12-31) — 실행 결과에 받은 사람 수가 나온다 ───────────────
select public.send_announcement(
  '2026-12-31-glass-mini-window',
  '✨ 포룸 업데이트! ''리퀴드 글래스'' 스타일과 ''미니 창''이 생겼어요. 한번 사용해 보세요.',
  E'* ''리퀴드 글래스'' 스타일은 개인 페이지에서 설정할 수 있어요.\n* ''미니 창''은 방 페이지의 글자수 입력 하단에 위치해있어요.'
) as sent_count;
