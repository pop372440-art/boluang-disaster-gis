create table public.daily_fire_briefs (
 report_day date primary key,
 retry_key uuid not null unique default gen_random_uuid(),
 card jsonb not null,
 created_at timestamptz not null default now(),
 last_attempt timestamptz,
 accepted_at timestamptz,
 result text not null default 'pending'
);
alter table public.daily_fire_briefs enable row level security;
revoke all on public.daily_fire_briefs from public,anon,authenticated;
grant select,insert,update on public.daily_fire_briefs to service_role;
-- 00:00 UTC is 07:00 Bangkok. Recheck only until 07:50 and only if unaccepted.
select cron.schedule('boluang-daily-fire-brief','*/10 0 * * *',$job$
 select net.http_post(
  url:='https://boluang-disaster-gis.vercel.app/api/cron/daily-fire',
  headers:=jsonb_build_object('Authorization','Bearer '||secret,'Content-Type','application/json'),
  body:='{}'::jsonb,timeout_milliseconds:=55000)
 from public.satellite_monitor where singleton and not exists (
 select 1 from public.daily_fire_briefs where report_day=(now() at time zone 'Asia/Bangkok')::date and accepted_at is not null);
$job$);
