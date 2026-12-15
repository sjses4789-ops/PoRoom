-- 로그인한 사용자(authenticated)가 테이블에 접근할 수 있게 권한을 부여한다.
-- 실제 접근 범위는 0001의 RLS 정책이 가족 단위·부모/아이 역할로 제한한다.
-- anon(비로그인)에게는 아무 권한도 주지 않는다.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  families, members, missions, schedule, places,
  parent_location, allowance_log, calls
to authenticated;
