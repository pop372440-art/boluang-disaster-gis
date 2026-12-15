-- Public executive page receives only clipped, simplified output via its server route.
create table public.executive_forests (
 code text primary key,
 kind text not null check(kind in ('reserve','park','reference')),
 name text not null,
 agency text not null,
 declared numeric,
 source text not null,
 source_url text not null,
 retrieved date not null,
 geom geometry(MultiPolygon,4326) not null check(st_isvalid(geom) and not st_isempty(geom))
);
create index executive_forests_idx on public.executive_forests using gist(geom);
create table public.executive_forest_scope (
 moo smallint primary key check(moo between 0 and 14),
 zone_name text not null unique,
 geom geometry(MultiPolygon,4326) not null check(st_isvalid(geom) and not st_isempty(geom))
);
alter table public.executive_forests enable row level security;
alter table public.executive_forest_scope enable row level security;
revoke all on public.executive_forests, public.executive_forest_scope from public,anon,authenticated;
grant select on public.executive_forests,public.executive_forest_scope to service_role;

-- moo 0 = entire tambon; 14 = part not uniquely covered by the village polygons.
create materialized view public.executive_forest_areas as
with parts as materialized (
 select s.moo,f.code,f.kind,st_collectionextract(st_intersection(f.geom,s.geom),3) g
 from public.executive_forest_scope s join public.executive_forests f on st_intersects(f.geom,s.geom)
), groups as (
 select moo,st_union(g) filter(where kind='reserve') r,st_union(g) filter(where kind='park') p,
 st_union(g) filter(where kind='reference') ref
 from parts group by moo
)
select s.moo,s.zone_name,round((st_area(s.geom::geography)/1600)::numeric,2) rai,
 round((coalesce(st_area(r::geography),0)/1600)::numeric,2) reserve,
 round((coalesce(st_area(p::geography),0)/1600)::numeric,2) park,
 round((coalesce(st_area(ref::geography),0)/1600)::numeric,2) reference,
 round((coalesce(st_area(st_collectionextract(st_intersection(r,p),3)::geography),0)/1600)::numeric,2) overlap,
 coalesce((select jsonb_agg(jsonb_build_object(
  'code',f.code,'kind',f.kind,'name',f.name,'agency',f.agency,'declared',f.declared,
  'source',f.source,'url',f.source_url,'retrieved',f.retrieved,
  'rai',round((st_area(a.g::geography)/1600)::numeric,2),
  'geom',st_asgeojson(st_simplifypreservetopology(a.g,0.000018),7)::jsonb)
  order by f.kind,f.code) from parts a join public.executive_forests f on f.code=a.code
  where a.moo=s.moo and not st_isempty(a.g) and st_area(a.g::geography)>0),'[]'::jsonb) features
from public.executive_forest_scope s left join groups using(moo);
create unique index executive_forest_area_id on public.executive_forest_areas(moo);
revoke all on public.executive_forest_areas from public,anon,authenticated;
grant select on public.executive_forest_areas to service_role;
