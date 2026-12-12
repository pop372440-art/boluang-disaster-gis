alter table public.fire_patrols add column field_data jsonb not null default '{}'::jsonb, add column auto_send boolean not null default false;
