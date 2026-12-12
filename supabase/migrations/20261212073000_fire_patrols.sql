create table public.fire_patrols (
id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), created_by uuid not null, occurred_at timestamptz not null, leader text not null, team_size int not null check(team_size between 1 and 9999), area text not null, lat float8 not null check(lat between -90 and 90), lng float8 not null check(lng between -180 and 180), result text not null, obstacles text not null, photo text not null, fire_key uuid not null default gen_random_uuid(), village_key uuid not null default gen_random_uuid(), fire_sent timestamptz, village_sent timestamptz, fire_by uuid, village_by uuid);
create table public.fire_downloads (filename text primary key, body text not null);
alter table public.fire_patrols enable row level security;
alter table public.fire_downloads enable row level security;
revoke all on public.fire_patrols, public.fire_downloads from public, anon, authenticated;
grant select,insert,update on public.fire_patrols to service_role;
grant select on public.fire_downloads to service_role;
