create table public.fire_volunteers(
 user_id uuid primary key, leader text not null, team_size int not null check(team_size between 1 and 9999),
 updated_at timestamptz not null default now()
);
create table public.fire_missions(
 id uuid primary key default gen_random_uuid(), event_key text not null, owner_id uuid not null,
 source text not null, lat double precision not null check(lat between -90 and 90),
 lng double precision not null check(lng between -180 and 180), area text not null,
 target jsonb not null default '{}', status text not null default 'accepted'
 check(status in ('accepted','checking','fighting','done','clear')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(event_key,owner_id)
);
create index fire_missions_recent on public.fire_missions(updated_at desc);
create table public.fire_mission_logs(
 id bigint generated always as identity primary key,mission_id uuid not null references public.fire_missions,
 actor uuid not null,status text not null,created_at timestamptz not null default now()
);
create index fire_mission_log_idx on public.fire_mission_logs(mission_id,created_at);
create table public.fire_coordination(event_key text primary key, approved_by uuid not null, approved_at timestamptz not null default now());
alter table public.fire_patrols add column mission_id uuid references public.fire_missions, add column outcome text;
create index patrol_mission_idx on public.fire_patrols(mission_id);
create index patrol_occurred_idx on public.fire_patrols(occurred_at);
alter table public.fire_missions enable row level security;
alter table public.fire_mission_logs enable row level security;
alter table public.fire_volunteers enable row level security;
alter table public.fire_coordination enable row level security;
revoke all on public.fire_missions,public.fire_mission_logs,public.fire_volunteers,public.fire_coordination from public,anon,authenticated;
grant select,insert,update on public.fire_missions,public.fire_volunteers,public.fire_coordination to service_role;
grant select,insert on public.fire_mission_logs to service_role;
create function public.log_fire_transition() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' or old.status is distinct from new.status then
  insert into public.fire_mission_logs(mission_id,actor,status) values(new.id,new.owner_id,new.status);
 end if;
 return new;
end $$;
create trigger fire_transition after insert or update on public.fire_missions for each row execute function public.log_fire_transition();
create function public.finish_fire_report() returns trigger language plpgsql set search_path='' as $$
declare m uuid:=new.mission_id;
begin
 if new.outcome is null then return new; end if;
 if new.outcome not in ('checking','fighting','done','clear') then raise exception 'invalid outcome'; end if;
 if m is null then
  insert into public.fire_missions(event_key,owner_id,source,lat,lng,area,target)
  values('patrol:'||new.id,new.created_by,coalesce(new.field_data->>'source','ลาดตระเวน'),new.lat,new.lng,new.area,
   jsonb_build_object('lat',new.lat,'lng',new.lng,'source','ลาดตระเวน','label',new.area,'extra',new.field_data)) returning id into m;
  update public.fire_patrols set mission_id=m where id=new.id;
 end if;
 update public.fire_missions set status=new.outcome,updated_at=now()
 where id=m and owner_id=new.created_by and status not in ('done','clear')
 and abs(lat-new.lat)<0.00001 and abs(lng-new.lng)<0.00001;
 if not found then raise exception 'mission unavailable'; end if;
 insert into public.fire_volunteers(user_id,leader,team_size) values(new.created_by,new.leader,new.team_size)
 on conflict(user_id) do update set leader=excluded.leader,team_size=excluded.team_size,updated_at=now();
 return new;
end $$;
create trigger fire_report_saved after insert on public.fire_patrols for each row execute function public.finish_fire_report();
revoke all on function public.log_fire_transition(),public.finish_fire_report() from public,anon,authenticated;
