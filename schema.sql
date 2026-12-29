-- جدول واحد: كل صف عنصر (عادة، مهمة، تسجيل يوم، إعدادات). data = null معناها محذوف.
create table public.items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) < 120),
  data jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index items_sync on public.items (user_id, updated_at);

create function public.items_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger items_touch before insert or update on public.items
  for each row execute function public.items_touch();

-- كل مستخدم يشوف ويعدل بياناته هو بس
alter table public.items enable row level security;
revoke all on public.items from anon, authenticated;
grant select, insert, update on public.items to authenticated;
create policy items_select on public.items for select to authenticated using ((select auth.uid()) = user_id);
create policy items_insert on public.items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy items_update on public.items for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
