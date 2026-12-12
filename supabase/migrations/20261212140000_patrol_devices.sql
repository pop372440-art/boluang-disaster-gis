create table public.patrol_devices(
 id uuid primary key default gen_random_uuid(),
 leader text not null check(char_length(trim(leader)) between 1 and 100),
 moo smallint not null check(moo between 1 and 13),
 issued_by uuid not null, issued_at timestamptz not null default now(),
 code_hash text unique, expires_at timestamptz not null default (now()+interval '15 minutes'),
 token_hash text unique, activated_at timestamptz, revoked_at timestamptz, revoked_by uuid,
 check(code_hash is null or token_hash is null)
);
alter table public.patrol_devices enable row level security;
revoke all on public.patrol_devices from public,anon,authenticated;
grant select,insert,update on public.patrol_devices to service_role;
