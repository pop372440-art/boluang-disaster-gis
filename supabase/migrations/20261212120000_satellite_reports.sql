create table public.satellite_reports (
 id uuid primary key default gen_random_uuid(),
 event_key text not null unique,
 observed_at timestamptz not null,
 created_at timestamptz not null default now(),
 created_by uuid,
 origin text not null,
 village text,
 cells jsonb not null check(jsonb_typeof(cells)='array' and jsonb_array_length(cells)=20),
 eligible boolean not null default false,
 sent_at timestamptz,
 last_attempt timestamptz,
 attempts integer not null default 0,
 check(not eligible or village is not null)
);
create index satellite_recent on public.satellite_reports(observed_at desc);
create table public.satellite_monitor (
 singleton boolean primary key default true check(singleton),
 secret text not null default gen_random_uuid()::text || gen_random_uuid()::text,
 checked_at timestamptz,
 state text,
 active_since timestamptz not null default now()
);
alter table public.satellite_reports enable row level security;
alter table public.satellite_monitor enable row level security;
revoke all on public.satellite_reports,public.satellite_monitor from public, anon, authenticated;
grant select, insert, update on public.satellite_reports to service_role;
grant select, update on public.satellite_monitor to service_role;
insert into public.satellite_monitor(singleton) values(true);
