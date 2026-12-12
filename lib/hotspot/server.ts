import type {SupabaseClient} from '@supabase/supabase-js'
import {matchesGroup} from '../staff/patrol'
import {maxAge,type Observation,type Saved} from './record'
import {message} from './notify'
import {villageContexts} from '../gis/area-context'
import blocks from '../../public/geojson/block.json'
export const zones=villageContexts(blocks)
export const columns='id,cells,village,observed_at,origin,eligible,staff_watch,sent_at'
export async function storeRows(db:SupabaseClient,rows:Observation[],origin:string,user:string|null){
 if(!rows.length)return []
 const {data,error}=await db.from('satellite_reports').upsert(rows.map(r=>({...r,origin,created_by:user})),{onConflict:'event_key',ignoreDuplicates:true}).select(columns)
 if(error)throw error
 return data as Saved[]
}
async function fireGroup(db:SupabaseClient,headers:Record<string,string>){
 const {data}=await db.from('line_group_destinations').select('line_target_id').eq('active',true).eq('target_type','group')
 const found=await Promise.all((data??[]).map(async ({line_target_id:id})=>{
  const response=await fetch('https://api.line.me/v2/bot/group/'+encodeURIComponent(id)+'/summary',{headers,cache:'no-store',signal:AbortSignal.timeout(4500)}).catch(()=>null)
  return response?.ok&&matchesGroup((await response.json()).groupName||'','fire')?id:null
 }))
 const ids=[...new Set(found.filter(Boolean))]
 return ids.length===1?ids[0]:null
}
export async function deliver(db:SupabaseClient,rows:Saved[]){
 const pending=rows.filter(r=>(r.eligible||r.staff_watch)&&!r.sent_at&&Date.parse(r.observed_at)>=Date.now()-maxAge).slice(0,10)
 const token=process.env.LINE_CHANNEL_ACCESS_TOKEN
 if(!pending.length||!token)return 0
 const headers={Authorization:'Bearer '+token}
 const fire=pending.some(p=>p.eligible)?await fireGroup(db,headers):null
 const staff=pending.some(p=>p.staff_watch)?(await db.from('line_group_destinations').select('line_target_id').eq('active',true).eq('target_type','group').eq('audience','staff').eq('routing_scope','all').maybeSingle()).data?.line_target_id:null
 const results=await Promise.allSettled(pending.map(async p=>{
  const to=p.staff_watch?staff:fire
  if(!to||p.eligible===p.staff_watch)return false
  const {data}=await db.from('satellite_reports').update({last_attempt:new Date().toISOString()}).eq('id',p.id).is('sent_at',null)
   .or('last_attempt.is.null,last_attempt.lt.'+new Date(Date.now()-90000).toISOString()).select('id').maybeSingle()
  if(!data)return false
  const res=await fetch('https://api.line.me/v2/bot/message/push',{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Line-Retry-Key':p.id},body:JSON.stringify({to,messages:[message(p)]}),signal:AbortSignal.timeout(6500)})
  if(!res.ok&&!(res.status===409&&res.headers.has('x-line-accepted-request-id')))return false
  const {error}=await db.from('satellite_reports').update({sent_at:new Date().toISOString()}).eq('id',p.id)
  return !error
 }))
 return results.filter(r=>r.status==='fulfilled'&&r.value).length
}
