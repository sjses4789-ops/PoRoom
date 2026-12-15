-- 부모가 아이에게 보내는 메시지(대시보드의 "엄마 메시지" 카드).
create table messages (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  sender uuid not null references auth.users(id),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on messages(family_id, created_at desc);

alter table messages enable row level security;
create policy msg_read on messages for select using (family_id = my_family());
create policy msg_parent on messages for insert
  with check (family_id = my_family() and my_role() = 'parent' and sender = auth.uid());

grant select, insert on messages to authenticated;
alter publication supabase_realtime add table messages;
