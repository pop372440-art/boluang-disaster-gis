import type {SupabaseClient} from '@supabase/supabase-js'
import {matchesGroup} from '../staff/patrol'
import {localRecord,mayNotify,type Observation,type Saved} from './record'
import {message,accepted} from './notify'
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
export async function fireGroup(db:SupabaseClient,headers:Record<string,string>){
 const {data}=await db.from('line_group_destinations').select('line_target_id').eq('active',true).eq('target_type','group')
 const found=await Promise.all((data??[]).map(async ({line_target_id:id})=>{
  const response=await fetch('https://api.line.me/v2/bot/group/'+encodeURIComponent(id)+'/summary',{headers,cache:'no-store',signal:AbortSignal.timeout(4500)}).catch(()=>null)
  return response?.ok&&matchesGroup((await response.json()).groupName||'','fire')?id:null
 }))
 const ids=[...new Set(found.filter(Boolean))]
 return ids.length===1?ids[0]:null
}
export async function deliver(db:SupabaseClient,rows:Saved[]){
 const pending=rows.filter(r=>mayNotify(r)).slice(0,10)
 const token=process.env.LINE_CHANNEL_ACCESS_TOKEN
 if(!pending.length||!token)return 0
 const headers={Authorization:'Bearer '+token}
 const to=await fireGroup(db,headers)
 if(!to)return 0
 const results=await Promise.allSettled(pending.map(async p=>{
  const {data}=await db.from('satellite_reports').update({last_attempt:new Date().toISOString()}).eq('id',p.id).is('sent_at',null)
   .or('last_attempt.is.null,last_attempt.lt.'+new Date(Date.now()-90000).toISOString()).select('id').maybeSingle()
  if(!data)return false
  const forest=await db.rpc('hotspot_forest_context',{report_id:p.id}).abortSignal(AbortSignal.timeout(2400)).then(r=>r.data??undefined,()=>undefined)
  const res=await fetch('https://api.line.me/v2/bot/message/push',{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Line-Retry-Key':p.id},body:JSON.stringify({to,messages:[message(p,forest)]}),signal:AbortSignal.timeout(6500)})
  if(!res.ok&&!(res.status===409&&res.headers.has('x-line-accepted-request-id')))return false
  const {error}=await db.from('satellite_reports').update({sent_at:new Date().toISOString()}).eq('id',p.id)
  return !error
 }))
 return results.filter(r=>r.status==='fulfilled'&&r.value).length
}

// A claim is queued in the same insert as the mission. A retry uses the mission UUID,
// distinct from the satellite report UUID used for the original push.
export async function notifyClaims(db:SupabaseClient,id?:string){
 const token=process.env.LINE_CHANNEL_ACCESS_TOKEN
 if(!token)return
 let query=db.from('fire_missions').select('id,owner_id,event_key,created_at').eq('claim_line_pending',true)
  .eq('source','ดาวเทียม').in('status',['accepted','checking','fighting']).gte('created_at',new Date(Date.now()-3600000).toISOString())
 if(id)query=query.eq('id',id)
 const {data}=await query.order('created_at').limit(10)
 if(!data?.length)return
 const headers={Authorization:'Bearer '+token}
 const to=await fireGroup(db,headers)
 if(!to)return
 await Promise.allSettled(data.map(async m=>{
  if(!m.event_key.startsWith('sat:'))return
  const {data:p}=await db.from('satellite_reports').select(columns).eq('event_key',m.event_key.slice(4)).maybeSingle()
  if(!p?.sent_at||!p.eligible||p.staff_watch||!localRecord(p))return
  const [device,staff,volunteer]=await Promise.all([
   db.from('patrol_devices').select('leader').eq('id',m.owner_id).maybeSingle(),
   db.from('staff_profiles').select('display_name').eq('user_id',m.owner_id).maybeSingle(),
   db.from('fire_volunteers').select('leader').eq('user_id',m.owner_id).maybeSingle()
  ])
  const leader=String(device.data?.leader||volunteer.data?.leader||staff.data?.display_name||'').trim()
  const name=leader&&!/[@\r\n]|\d{8}/.test(leader)?leader.slice(0,80):'รหัส '+m.id.slice(0,8)
  const res=await fetch('https://api.line.me/v2/bot/message/push',{method:'POST',
   headers:{...headers,'Content-Type':'application/json','X-Line-Retry-Key':m.id},
   body:JSON.stringify({to,messages:[accepted(p,name,m.created_at)]}),signal:AbortSignal.timeout(6500)})
  if(res.ok||res.status===409&&res.headers.has('x-line-accepted-request-id'))
   await db.from('fire_missions').update({claim_line_pending:false,claim_line_sent_at:new Date().toISOString()}).eq('id',m.id).eq('claim_line_pending',true)
 }))
}
