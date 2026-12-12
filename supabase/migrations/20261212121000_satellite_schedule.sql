-- Run only after the production satellite endpoint is deployed.
update public.satellite_monitor set active_since=now() where singleton;
select cron.schedule('boluang-satellite-10min','*/10 * * * *',$job$
 select net.http_post(
  url:='https://boluang-disaster-gis.vercel.app/api/cron/hotspots',
  headers:=jsonb_build_object('Authorization','Bearer '||secret,'Content-Type','application/json'),
  body:='{}'::jsonb,timeout_milliseconds:=55000)
 from public.satellite_monitor where singleton;
$job$);
