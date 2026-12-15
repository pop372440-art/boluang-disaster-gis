-- Run once as DB owner in one transaction. Bind four verified pg_net response IDs and
-- the Mae Tho geometry in parks.json. Never use display geometry to certify boundaries.
create temp table input_forest on commit drop as
select tag,f->'properties' p,st_collectionextract(st_makevalid(st_force2d(st_geomfromgeojson(f->'geometry'))),3) g
from (values ('tambon',:tambon),('villages',:villages),('reserve',:reserve),('park',:park)) v(tag,request)
join net._http_response h on h.id=v.request and status_code=200
cross join lateral jsonb_array_elements(h.content::jsonb->'features') f;
insert into public.executive_forest_scope
select 0,'ตำบลบ่อหลวง',st_multi(st_union(g)) from input_forest where tag='tambon';
with clipped as materialized (
 select array_position(array['บ้านบ่อหลวง','บ้านวังกอง','บ้านขุน','บ้านนาฟ่อน','บ้านแม่ลายเหนือ','บ้านแม่ลายใต้','บ้านพุย','บ้านกิ่วลม','บ้านแม่สะนาม','บ้านเตียนอาง','บ้านบ่อสะแง๋','บ้านบ่อพะแวน','บ้านแม่หืด'],p->>'own_villag') moo,
 p->>'own_villag' n,st_collectionextract(st_intersection(g,s.geom),3) g
 from input_forest cross join public.executive_forest_scope s where tag='villages' and s.moo=0
)
insert into public.executive_forest_scope
select a.moo,a.n,st_multi(st_collectionextract(st_makevalid(st_difference(a.g,coalesce((select st_union(b.g) from clipped b where b.moo<>a.moo and st_intersects(a.g,b.g)),st_geomfromtext('POLYGON EMPTY',4326)))),3)) from clipped a;
insert into public.executive_forest_scope
select 14,'รอตรวจแนวเขตหมู่บ้าน',st_multi(st_collectionextract(st_makevalid(st_difference(geom,(select st_union(geom) from public.executive_forest_scope where moo between 1 and 13))),3)) from public.executive_forest_scope where moo=0;
with src(code,kind,name,agency,declared,source,url,g) as (
 select p->>'NRF_CODE','reserve',p->>'FR_NAME','กรมป่าไม้ · '||(p->>'OFFICE'),(p->>'AREA_RAI')::numeric,
 'กรมทรัพยากรธรณี · DB3 NATIONAL FOREST','https://gisportal.dmr.go.th/arcgis/rest/services/Data_Production/DB3_NATIONAL_FOREST/MapServer/0',g
 from input_forest where tag='reserve' and p->>'PROVINCE'='เชียงใหม่'
 union all
 select 'DNP-'||(p->>'dnp_code'),'park',p->>'name_th','กรมอุทยานแห่งชาติ สัตว์ป่า และพันธุ์พืช',(p->>'ann_area_r')::numeric,
 'GIS กรมประมง · ชั้นข้อมูลปี 2568','https://gisportal.fisheries.go.th/arcgis/rest/services/Hosted/%E0%B8%9E%E0%B8%B7%E0%B9%89%E0%B8%99%E0%B8%97%E0%B8%B5%E0%B9%88%E0%B8%9B%E0%B9%88%E0%B8%B2%E0%B8%AD%E0%B8%99%E0%B8%B8%E0%B8%A3%E0%B8%B1%E0%B8%81%E0%B8%A9%E0%B9%8C%E0%B8%95%E0%B8%B2%E0%B8%A1%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B8%81%E0%B8%B2%E0%B8%A8%E0%B8%A3%E0%B8%B2%E0%B8%8A%E0%B8%81%E0%B8%B4%E0%B8%88%E0%B8%88%E0%B8%B2/FeatureServer/21',g
 from input_forest where tag='park' and p->>'type'='NPRK'
 union all
 select 'OSM-21372234','reference','อุทยานแห่งชาติแม่โถ','กรมอุทยานแห่งชาติ สัตว์ป่า และพันธุ์พืช',null,
 '© OpenStreetMap contributors · ODbL · แนวอ้างอิง รอตรวจสอบ','https://www.openstreetmap.org/relation/21372234',st_makevalid(st_geomfromgeojson(:maetho))
), pieces as (
 select code,kind,name,agency,declared,source,url,st_multi(st_collectionextract(st_makevalid(st_intersection(g,s.geom)),3)) geom
 from src cross join public.executive_forest_scope s where moo=0
)
insert into public.executive_forests
select code,kind,name,agency,declared,source,url,date '2026-12-15',geom from pieces where not st_isempty(geom);
refresh materialized view public.executive_forest_areas;
do $checks$
begin
 if (select count(*) from public.executive_forest_scope)<>15
 or (select count(*) from public.executive_forests where kind='reserve')<>3
 or (select count(*) from public.executive_forests where kind in ('park','reference'))<>2
 or (select abs(sum(case when moo=0 then -rai else rai end)) from public.executive_forest_areas)>1
 then raise exception 'Forest inventory or village coverage mismatch'; end if;
end $checks$;
select moo,zone_name,rai,reserve,park,reference,overlap from public.executive_forest_areas where moo in(0,14);
