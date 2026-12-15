-- Existing missions stay unqueued. Only newly confirmed satellite claims opt in.
alter table public.fire_missions add column claim_line_pending boolean not null default false,
 add column claim_line_sent_at timestamptz;
create index fire_missions_pending_claim on public.fire_missions(created_at) where claim_line_pending;
create function public.hotspot_forest_context(report_id uuid)
returns table(kind text,name text,agency text)
language sql stable security invoker set search_path=public,extensions as $$
 select f.kind,f.name,f.agency from public.satellite_reports s
 join public.executive_forests f on st_covers(f.geom,st_setsrid(st_point((s.cells->>4)::float,(s.cells->>3)::float),4326))
 where s.id=report_id and s.eligible and not s.staff_watch order by f.kind,f.code
$$;
revoke all on function public.hotspot_forest_context(uuid) from public,anon,authenticated;
grant execute on function public.hotspot_forest_context(uuid) to service_role;
