alter type public.staff_role add value if not exists 'executive';
alter table public.staff_profiles add column coordinator boolean not null default false,
 add column deputy_from timestamptz, add column deputy_until timestamptz;
create table public.gis_case_instructions(
 id uuid primary key default gen_random_uuid(), report_id uuid not null references public.boluang_disaster_reports(id),
 actor uuid not null, created_at timestamptz not null default now(), message text not null check(length(trim(message)) between 1 and 500)
);
create index on public.gis_case_instructions(report_id,created_at desc);
alter table public.gis_case_instructions enable row level security;
revoke all on public.gis_case_instructions, public.boluang_disaster_reports, public.gis_live_reports from public, anon, authenticated;
grant select,insert on public.gis_case_instructions to service_role;
create function public.gis_decide_case(case_id uuid, reviewer uuid, submitted timestamptz, accept boolean, reason text, ip text, session_key text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 p public.staff_profiles%rowtype;
 unit text;
 owner_unit text;
 stamp timestamptz:=clock_timestamp();
begin
 select * into p from public.staff_profiles where user_id=reviewer and active for share;
 if not found or accept is null or submitted is null or reason is null or length(reason)>2000 or (not accept and trim(reason)='') then return false; end if;
 if not (p.role='approver' or (p.role='operator' and coalesce(stamp>=p.deputy_from and stamp<p.deputy_until,false))) then return false; end if;
 select nullif(raw_app_meta_data->>'gis_department','') into unit from auth.users where id=reviewer;
 if not found or (unit is null and p.role='operator') then return false; end if;
 select department into owner_unit from public.gis_dispatch_orders where report_id=case_id order by revision desc limit 1;
 if owner_unit is null or (unit is not null and unit<>owner_unit) then return false; end if;
 update public.boluang_disaster_reports set
 status=case when accept then 'ดำเนินการเสร็จแล้ว' else 'กำลังดำเนินการ' end,
 workflow_state=case when accept then 'closed' else 'in_progress' end,
 resolved_at=case when accept then stamp end, resolved_by=case when accept then reviewer::text end,
 approved_at=case when accept then stamp end,approved_by=case when accept then reviewer end,
 approval_note=reason,last_modified_at=stamp,last_modified_by=reviewer,last_modified_role=p.role,last_ip_hash=ip,last_session_hash=session_key
 where id=case_id and workflow_state='pending_approval' and closure_requested_by<>reviewer and closure_requested_at=submitted;
 if not found then return false; end if;
 insert into public.staff_case_actions(report_id,action_kind,details,actor_id,actor_role,ip_hash,session_hash)
 values(case_id,case when accept then 'closure_approval' else 'closure_rejection' end,reason,reviewer,p.role,ip,session_key);
 return true;
end $$;
revoke all on function public.gis_decide_case(uuid,uuid,timestamptz,boolean,text,text,text) from public,anon,authenticated;
grant execute on function public.gis_decide_case(uuid,uuid,timestamptz,boolean,text,text,text) to service_role;
alter table public.gis_case_instructions add column assignee uuid, add column department text;
create function public.gis_unit_staff(unit_name text) returns table(uid uuid,label text)
language sql stable security definer set search_path='' as $$
 select p.user_id,coalesce(nullif(p.display_name,''),split_part(u.email,'@',1))
 from public.staff_profiles p join auth.users u on u.id=p.user_id
 where p.active and p.role='operator' and u.raw_app_meta_data->>'gis_department'=unit_name
 order by 2
$$;
revoke all on function public.gis_unit_staff(text) from public,anon,authenticated;
grant execute on function public.gis_unit_staff(text) to service_role;
