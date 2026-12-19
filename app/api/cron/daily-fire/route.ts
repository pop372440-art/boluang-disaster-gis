import {bulletin} from '@/lib/hotspot/bulletin'
import {statistics,meanDust} from '@/lib/hotspot/brief-stats'
import {timingSafeEqual} from 'node:crypto'
import {staffServerClient} from '@/lib/staff/security'
import {base} from '@/lib/hotspot/notify'
import {fireGroup} from '@/lib/hotspot/server'
import {dailyCard,windowFor} from '@/lib/hotspot/daily'

export const maxDuration=60
const reply=(state:string,status=200)=>Response.json({state},{status,headers:{'Cache-Control':'no-store'}})
export async function POST(req:Request){
 const auth=Buffer.from(req.headers.get('authorization')||'')
 if(auth.length!==79)return reply('unauthorized',401)
 const db=staffServerClient()
 const {data:monitor}=await db.from('satellite_monitor').select('secret,state,checked_at,active_since').single()
 if(!monitor||!timingSafeEqual(auth,Buffer.from('Bearer '+monitor.secret)))return reply('unauthorized',401)
 const now=Date.now()
 const {key,start,end,due}=windowFor(now)
 const preview=new URL(req.url).searchParams.get('preview')==='1'
 // Explicit same-day recovery uses the same database row and LINE retry key as cron.
 const requested=req.headers.get('x-brief-day')
 if(requested!==null&&(requested!==key||now<end))return reply('invalid_day',400)
 if(!due&&!preview&&requested!==key)return reply('outside_window')
 const table='daily_fire_briefs'
 const {data:existing,error}=await db.from(table).select('accepted_at,card').eq('report_day',key).maybeSingle()
 if(error)return reply('storage_error',503)
 if(existing?.accepted_at&&!preview)return reply('already_accepted')
 const token=process.env.LINE_CHANNEL_ACCESS_TOKEN
 if(!token)return reply('missing_token',503)
 const headers={Authorization:'Bearer '+token}
 const to=await fireGroup(db,headers)
 if(!to)return reply('group_unavailable',503)
 if(!existing||preview){
  const [points,teams,air,stats,mean]=await Promise.all([
   db.from('satellite_reports').select('event_key,observed_at,cells,village,origin',{count:'exact'})
    .eq('eligible',true).eq('staff_watch',false).gte('observed_at',new Date(start).toISOString()).lt('created_at',new Date(end).toISOString()).lt('observed_at',new Date(end).toISOString()),
   db.from('fire_missions').select('event_key,status',{count:'exact'}).eq('source','ดาวเทียม').gte('created_at',new Date(start).toISOString()),
   fetch(base+'/api/environment/summary',{cache:'no-store',signal:AbortSignal.timeout(18000)})
    .then(async r=>r.ok?(await r.json()).airQuality?.current:undefined).catch(()=>undefined),statistics(end).catch(()=>undefined),meanDust(end).catch(()=>null)
  ])
  const healthy=monitor.state==='ready'&&now-Date.parse(monitor.checked_at)<25*60000&&Date.parse(monitor.active_since)<=start
  const card=dailyCard(now,points.count===points.data?.length?points.data:null,teams.count===teams.data?.length?teams.data:null,air,healthy,stats,mean)
  if(preview){
   const check=await fetch('https://api.line.me/v2/bot/message/validate/push',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({messages:bulletin(key,existing?.card??card).messages}),signal:AbortSignal.timeout(6500)})
   const profile=await fetch('https://api.line.me/v2/bot/info',{headers,cache:'no-store',signal:AbortSignal.timeout(4000)})
    .then(async r=>{if(!r.ok)return null;const {basicId,displayName}=await r.json();return {basicId,displayName}}).catch(()=>null)
   const quota=async(path:string)=>fetch('https://api.line.me/v2/bot/message/quota'+path,{headers,cache:'no-store',signal:AbortSignal.timeout(4500)})
    .then(async r=>r.ok?r.json():null).catch(()=>null)
   const [limit,used]=await Promise.all([quota(''),quota('/consumption')])
   return Response.json({limit:limit?.value,used:used?.totalUsage,profile,validated:check.ok,status:check.status,summary:(existing?.card??card).altText,stats,mean,healthy,registered:points.count,missions:teams.count},{headers:{'Cache-Control':'no-store'}})
  }
  const {error:write}=await db.from(table).upsert({report_day:key,card},{onConflict:'report_day',ignoreDuplicates:true})
  if(write)return reply('storage_error',503)
 }
 const {data:job,error:lock}=await db.from(table).update({last_attempt:new Date().toISOString(),result:'sending'})
  .eq('report_day',key).is('accepted_at',null).or('last_attempt.is.null,last_attempt.lt.'+new Date(now-120000).toISOString())
  .select('card,retry_key').maybeSingle()
 if(lock)return reply('storage_error',503)
 if(!job)return reply('already_claimed')
 const res=await fetch('https://api.line.me/v2/bot/message/push',{method:'POST',
  headers:{...headers,'Content-Type':'application/json','X-Line-Retry-Key':job.retry_key},
  body:JSON.stringify({to,messages:bulletin(key,job.card).messages}),signal:AbortSignal.timeout(8500)}).catch(()=>null)
 const ok=res?.ok||(res?.status===409&&res.headers.has('x-line-accepted-request-id'))
 const reason=res?.status===429?await res.json().then(body=>/monthly limit/i.test(body.message)?'monthly_limit':'rate_or_quota').catch(()=>'unknown'):undefined
 const result=ok?'accepted':'retry_'+(res?.status||'timeout')
 const {error:save}=await db.from(table).update({result,accepted_at:ok?new Date().toISOString():null}).eq('report_day',key).is('accepted_at',null)
 if(reason&&!save)return reply(result+'_'+reason,503)
 return reply(save?'storage_error':result,ok&&!save?200:503)
}
