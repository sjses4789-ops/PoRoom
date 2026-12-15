-- 집으로(homeroad) 초기 스키마. 기존 PoRoom 프로젝트와 별개의 Supabase 프로젝트에 적용한다.

create table families (
  id uuid primary key default gen_random_uuid(),
  invite_code text unique not null,
  created_at timestamptz not null default now()
);

create table members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  family_id uuid not null references families(id) on delete cascade,
  role text not null check (role in ('parent','child')),
  display_name text not null,
  created_at timestamptz not null default now()
);
create index on members(family_id);

create table missions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  title text not null,
  items text[] not null default '{}',
  reward int not null default 0 check (reward >= 0),
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index on missions(family_id);

create table schedule (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7), -- 1=월 … 7=일
  start_min int not null check (start_min between 0 and 1439),
  end_min int not null check (end_min between 1 and 1440),
  title text not null,
  bring text[] not null default '{}'
);
create index on schedule(family_id);

create table places (
  family_id uuid primary key references families(id) on delete cascade,
  work_lat double precision, work_lng double precision,
  home_lat double precision, home_lng double precision
);

-- 부모의 현재 위치(가족당 1행). 아이에게는 거리 계산에 필요한 값만 보인다.
create table parent_location (
  family_id uuid primary key references families(id) on delete cascade,
  lat double precision not null, lng double precision not null,
  updated_at timestamptz not null default now()
);

create table allowance_log (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  amount int not null,
  reason text not null,
  created_at timestamptz not null default now()
);
create index on allowance_log(family_id);

-- 영상통화/카메라 확인 요청: 상대가 accepted 해야만 연결한다(양쪽 동의).
create table calls (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  kind text not null check (kind in ('video','camera')),
  requested_by uuid not null references auth.users(id),
  status text not null default 'requested'
    check (status in ('requested','accepted','declined','ended')),
  created_at timestamptz not null default now()
);
create index on calls(family_id);

-- 내 가족/역할 (RLS에서 사용)
create function my_family() returns uuid
  language sql stable security definer set search_path = public
  as $$ select family_id from members where user_id = auth.uid() $$;
create function my_role() returns text
  language sql stable security definer set search_path = public
  as $$ select role from members where user_id = auth.uid() $$;

alter table families enable row level security;
alter table members enable row level security;
alter table missions enable row level security;
alter table schedule enable row level security;
alter table places enable row level security;
alter table parent_location enable row level security;
alter table allowance_log enable row level security;
alter table calls enable row level security;

create policy fam_read on families for select using (id = my_family());
create policy mem_read on members for select using (family_id = my_family());

create policy mis_read on missions for select using (family_id = my_family());
create policy mis_parent on missions for all
  using (family_id = my_family() and my_role() = 'parent')
  with check (family_id = my_family() and my_role() = 'parent');

create policy sch_read on schedule for select using (family_id = my_family());
create policy sch_parent on schedule for all
  using (family_id = my_family() and my_role() = 'parent')
  with check (family_id = my_family() and my_role() = 'parent');

create policy pl_read on places for select using (family_id = my_family());
create policy pl_parent on places for all
  using (family_id = my_family() and my_role() = 'parent')
  with check (family_id = my_family() and my_role() = 'parent');

create policy loc_read on parent_location for select using (family_id = my_family());
create policy loc_parent on parent_location for all
  using (family_id = my_family() and my_role() = 'parent')
  with check (family_id = my_family() and my_role() = 'parent');

create policy log_read on allowance_log for select using (family_id = my_family());
create policy log_parent on allowance_log for insert
  with check (family_id = my_family() and my_role() = 'parent');

create policy call_read on calls for select using (family_id = my_family());
create policy call_insert on calls for insert
  with check (family_id = my_family() and requested_by = auth.uid());
-- 응답/종료는 요청자가 아닌 가족 구성원만 accepted/declined 가능, 요청자는 ended 만 가능
create policy call_update on calls for update
  using (family_id = my_family())
  with check (family_id = my_family()
    and ((requested_by <> auth.uid() and status in ('accepted','declined','ended'))
      or (requested_by = auth.uid() and status = 'ended')));

-- 가족 만들기(부모) / 초대코드로 합류(아이 또는 다른 부모)
create function create_family(p_name text) returns text
  language plpgsql security definer set search_path = public as $$
declare f uuid; code text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then
    raise exception 'already in a family'; end if;
  code := upper(substr(md5(gen_random_uuid()::text), 1, 6));
  insert into families(invite_code) values (code) returning id into f;
  insert into members(user_id, family_id, role, display_name) values (auth.uid(), f, 'parent', p_name);
  insert into places(family_id) values (f);
  return code;
end $$;

create function join_family(p_code text, p_name text, p_role text) returns void
  language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_role not in ('parent','child') then raise exception 'bad role'; end if;
  select id into f from families where invite_code = upper(p_code);
  if f is null then raise exception 'invalid code'; end if;
  insert into members(user_id, family_id, role, display_name) values (auth.uid(), f, p_role, p_name);
end $$;

-- 아이가 미션 완료 체크 → 보상이 용돈 기록에 한 번만 적립된다.
create function complete_mission(p_id uuid) returns void
  language plpgsql security definer set search_path = public as $$
declare m missions;
begin
  select * into m from missions where id = p_id and family_id = my_family() for update;
  if m.id is null then raise exception 'not found'; end if;
  if m.done then return; end if;
  update missions set done = true, done_at = now() where id = p_id;
  if m.reward > 0 then
    insert into allowance_log(family_id, amount, reason) values (m.family_id, m.reward, m.title);
  end if;
end $$;

grant execute on function create_family(text), join_family(text,text,text), complete_mission(uuid) to authenticated;
revoke execute on function create_family(text), join_family(text,text,text), complete_mission(uuid) from anon;

alter publication supabase_realtime add table missions, schedule, parent_location, allowance_log, calls, places;

-- (새 프로젝트용) 접근 권한 — 이미 0001을 적용했다면 0002_grants.sql을 실행한다.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  families, members, missions, schedule, places,
  parent_location, allowance_log, calls
to authenticated;
