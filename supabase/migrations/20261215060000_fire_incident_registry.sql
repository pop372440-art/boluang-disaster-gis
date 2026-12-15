begin;
alter table public.fire_patrols add column damage_rai numeric(10,2) check(damage_rai>=0);
create table public.fire_incidents(
 id uuid primary key default gen_random_uuid(), keys text[] not null check(cardinality(keys)>0),
 occurred_at timestamptz not null, lat double precision not null, lng double precision not null,
 village text not null, state text not null check(state in ('checking','fighting','controlled','closed','clear')),
 team text not null, evidence text not null, cause text not null, land text not null,
 rai numeric(10,2) check(rai>=0), shape jsonb, verified boolean not null default false,
 editor uuid not null, revised timestamptz not null default now(), revision int not null default 1,
 check(not verified or (rai is not null and evidence<>'' and state in ('fighting','controlled','closed')))
);
create index fire_incidents_date on public.fire_incidents(occurred_at);
create table public.fire_incident_sources(source_key text primary key,incident_id uuid not null references public.fire_incidents);
create table public.fire_versions(incident_id uuid references public.fire_incidents,revision int,snapshot jsonb not null,primary key(incident_id,revision));
create table public.fire_coverage(id uuid primary key default gen_random_uuid(),start_day date not null,end_day date not null,
 evidence text not null,editor uuid not null,recorded timestamptz not null default now(),check(end_day>=start_day));
create function public.fire_snapshot() returns trigger language plpgsql set search_path='' as $$
begin
 delete from public.fire_incident_sources where incident_id=new.id;
 insert into public.fire_incident_sources select unnest(new.keys),new.id;
 insert into public.fire_versions values(new.id,new.revision,to_jsonb(new));
 return new;
end $$;
create trigger fire_snapshot after insert or update on public.fire_incidents for each row execute function public.fire_snapshot();
alter table public.fire_incidents enable row level security;
alter table public.fire_versions enable row level security;
alter table public.fire_incident_sources enable row level security;
alter table public.fire_coverage enable row level security;
revoke all on public.fire_incidents,public.fire_versions,public.fire_incident_sources,public.fire_coverage from public,anon,authenticated;
grant select,insert,update on public.fire_incidents to service_role;
grant select,insert on public.fire_versions,public.fire_coverage to service_role;
grant select,insert,delete on public.fire_incident_sources to service_role;
create view public.fire_inputs with(security_invoker=true) as
 select 'citizen:'||id as key,created_at as at_time,latitude::float8 lat,longitude::float8 lng,'ประชาชน' kind, risk_type detail, reporter_name test_name,description test_text,null::uuid photo_id,null::numeric estimate,'c'||id as uid
 from public.boluang_disaster_reports where risk_type ~* 'ไฟป่า|หมอกควัน|PM2|ฝุ่น'
 union all
 select 'sat:'||event_key,observed_at,(cells->>3)::float8,(cells->>4)::float8,'ดาวเทียม',cells->>7,origin,cells->>0,null,null,'s'||id from public.satellite_reports where origin !~* 'sample|test|mock|demo'
 union all
 select coalesce(m.event_key,'patrol:'||p.id),p.occurred_at,p.lat,p.lng,'ลาดตระเวน',p.leader||' ('||p.team_size||' นาย) · '||p.result,p.leader,p.result,case when p.photo is not null then p.id end,p.damage_rai,'p'||p.id
 from public.fire_patrols p left join public.fire_missions m on m.id=p.mission_id;
revoke all on public.fire_inputs from public,anon,authenticated;
grant select on public.fire_inputs to service_role;
commit;
