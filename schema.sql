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

-- التذكير: التطبيق بيكتب المواعيد الجاية، وكل دقيقة السيرفر بيبعت اللي جه وقته.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.push_subs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- عناوين شركات الإشعارات المعروفة بس، عشان السيرفر ميبعتش لأي عنوان تاني
  endpoint text not null check (length(endpoint) < 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|notify\.windows\.com|push\.services\.mozilla\.com)/'),
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  primary key (user_id, endpoint)
);
create table public.reminders (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task text not null check (length(task) < 120),
  fire_at timestamptz not null,
  title text not null check (length(title) < 1000),
  body text not null default '' check (length(body) < 300),
  primary key (user_id, task, fire_at)
);
create index reminders_due on public.reminders (fire_at);

alter table public.push_subs enable row level security;
alter table public.reminders enable row level security;
revoke all on public.push_subs, public.reminders from anon, authenticated;
grant select, insert, update, delete on public.push_subs, public.reminders to authenticated;
create policy push_subs_own on public.push_subs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy reminders_own on public.reminders for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- استبدال كل المواعيد الجاية مرة واحدة. اللي جه وقته بيفضل لحد ما يتبعت.
create function public.set_reminders(rows jsonb) returns void language sql set search_path = '' as $$
  delete from public.reminders where user_id = (select auth.uid()) and fire_at > now();
  insert into public.reminders (user_id, task, fire_at, title, body)
  select (select auth.uid()), r.task, r.at, left(r.title, 900), left(coalesce(r.body, ''), 250)
  from jsonb_to_recordset(rows) as r(task text, at timestamptz, title text, body text)
  where r.at > now() order by r.at limit 500
  on conflict do nothing;
$$;
revoke all on function public.set_reminders(jsonb) from public, anon;
grant execute on function public.set_reminders(jsonb) to authenticated;

-- مفاتيح الإرسال: السيرفر بيعملها لنفسه أول مرة، ومحدش من بره يقدر يقراها
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.push_config (id boolean primary key default true check (id), secret text not null default encode(extensions.gen_random_bytes(32), 'hex'), vapid jsonb);
insert into private.push_config default values;

create function public.push_vapid(fresh jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if fresh is not null then update private.push_config set vapid = fresh where vapid is null; end if;
  return (select vapid from private.push_config);
end $$;
create function public.claim_reminders(key text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  if key is distinct from (select secret from private.push_config) then return null; end if;
  with due as (delete from public.reminders where fire_at <= now() returning *)
  select coalesce(jsonb_agg(jsonb_build_object('task', d.task, 'title', d.title, 'body', d.body, 'user', d.user_id,
    'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]') into out
  from due d join public.push_subs s using (user_id) where d.fire_at > now() - interval '1 hour';
  return out;
end $$;
revoke all on function public.push_vapid(jsonb), public.claim_reminders(text) from public, anon, authenticated;
grant execute on function public.push_vapid(jsonb), public.claim_reminders(text) to service_role;

create function private.kick() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.reminders where fire_at <= now()) then
    perform net.http_post(url := 'https://sbwnidlvkqctdsbeuzey.supabase.co/functions/v1/remind',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-key', (select secret from private.push_config)), body := '{}'::jsonb);
  end if;
end $$;
revoke all on function private.kick() from public, anon, authenticated;
select cron.schedule('khotwa-remind', '* * * * *', 'select private.kick()');
select cron.schedule('khotwa-cron-log', '10 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);
