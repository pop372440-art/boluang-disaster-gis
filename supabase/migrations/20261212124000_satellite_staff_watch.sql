alter table public.satellite_reports
 add column staff_watch boolean not null default false,
 add constraint satellite_single_audience check (not (staff_watch and eligible));
