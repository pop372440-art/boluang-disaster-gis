create table public.gis_test_archive(
 report_id uuid primary key references public.boluang_disaster_reports(id) on delete restrict,
 archived_at timestamptz not null default now(), actor uuid, reason text not null);
alter table public.gis_test_archive enable row level security;
revoke all on public.gis_test_archive from public,anon,authenticated,service_role;
grant select,insert on public.gis_test_archive to service_role;
create view public.gis_live_reports with (security_invoker=true) as
select r.* from public.boluang_disaster_reports r where not exists(select 1 from public.gis_test_archive a where a.report_id=r.id);
revoke all on public.gis_live_reports from public,anon,authenticated,service_role;
grant select on public.gis_live_reports to service_role;
do $$ declare d text:=pg_get_viewdef('public.fire_inputs'::regclass,true); begin
if strpos(d,'FROM boluang_disaster_reports')=0 then raise exception 'view changed'; end if;
execute 'create or replace view public.fire_inputs with (security_invoker=true) as '||replace(d,'FROM boluang_disaster_reports','FROM public.gis_live_reports AS boluang_disaster_reports');
end $$;
insert into public.gis_test_archive(report_id,reason)
select id,'Confirmed field test archived by authorized maintenance, 2026-12-26' from public.boluang_disaster_reports where id='abcfcff2-79bd-4a28-9d62-8e75dd091fb7' and created_at='2026-12-26 19:41:22.443393+07' and workflow_state='closed';