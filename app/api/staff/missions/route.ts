import {patrolAccess} from '@/lib/staff/device'
import {staffErrorResponse} from '@/lib/staff/security'
import {eventKey,permission} from '@/lib/staff/missions'
import {targetOf,isTestReport,locate,villageName,type Target} from '@/lib/gis/patrol-location'
import {feedTarget} from '@/lib/hotspot/record'
import {zones,columns} from '@/lib/hotspot/server'
import {base} from '@/lib/hotspot/notify'
import {assessment} from '@/lib/hotspot/boundary'
import type {SupabaseClient} from '@supabase/supabase-js'

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const bad=(error:string)=>reply({error},409)
const fields='id,event_key,owner_id,area,source,status,target,updated_at'
async function resolve(db:SupabaseClient,key:string):Promise<Target|null>{
 if(key.startsWith('citizen:')){
  const {data:r}=await db.from('boluang_disaster_reports').select('id,latitude,longitude,risk_type,created_at,description,reporter_name').eq('id',key.slice(8)).in('workflow_state',['received','in_progress']).maybeSingle()
  if(!r||isTestReport(r.reporter_name,r.description)||!/ไฟ|หมอกควัน|ฝุ่น|PM2/i.test(r.risk_type))return null
  const t=targetOf(r,false)
  return t&&assessment(t.lat,t.lng).inside?t:null
 }
 if(!key.startsWith('sat:'))return null
 const {data}=await db.from('satellite_reports').select(columns).eq('event_key',key.slice(4)).maybeSingle()
 if(data&&(data.eligible||data.staff_watch))return targetOf(feedTarget(data),true)
 const res=await fetch(base+'/api/environment/summary?latitude=18.1633&longitude=98.3744',{cache:'no-store',signal:AbortSignal.timeout(15000)})
 const {fire}=await res.json()
 if(fire?.state==='ready')for(const r of fire.hotspots){
  const t=targetOf(r,true)
  if(t&&eventKey(t)===key)return t
 }
 return null
}
export async function GET(req:Request){
 try{
  const {client,user,role,device}=await patrolAccess(req)
  const q=new URL(req.url).searchParams
  const log=q.get('log')
  if(log&&device){
   const {data}=await client.from('fire_missions').select('id').eq('id',log).eq('owner_id',user.id).maybeSingle()
   if(!data)return bad('เฉพาะงานของเครื่องนี้')
  }
  if(log){
   const {data,error}=await client.from('fire_mission_logs').select('status,created_at').eq('mission_id',log).order('created_at')
   if(error)throw error
   return reply({data})
  }
  const [missions,profiles,teams,coord]=await Promise.all([
   device?client.from('fire_missions').select(fields).eq('owner_id',user.id).order('updated_at',{ascending:false}).limit(100):client.from('fire_missions').select(fields).order('updated_at',{ascending:false}).limit(500),
   client.from('staff_profiles').select('user_id,display_name').eq('active',true),
   client.from('fire_volunteers').select('user_id,leader,team_size'),
   client.from('fire_coordination').select('event_key').order('approved_at',{ascending:false}).limit(500)
  ])
  if(missions.error||profiles.error||teams.error||coord.error)throw Error()
  const me=teams.data.find(t=>t.user_id===user.id)
  const profile=profiles.data.find(p=>p.user_id===user.id)
  const accountName=[user.user_metadata?.full_name,user.user_metadata?.name].find(n=>typeof n==='string'&&n.trim()&&n.length<=150&&!n.includes('@'))
  const roster=new Map(profiles.data.map(p=>[p.user_id,p.display_name||teams.data.find(t=>t.user_id===p.user_id)?.leader]))
  return reply({device,uid:user.id,role,leader:me?.leader||profile?.display_name||accountName||'',size:me?.team_size||1,
   names:device||role==='viewer'?[]:[...new Set([...roster.values()].filter(Boolean))],approved:coord.data.map(c=>c.event_key),
   missions:missions.data.map(({owner_id,...m})=>({...m,mine:owner_id===user.id,team:roster.get(owner_id)||'ชุดปฏิบัติการ'}))})
 }catch(e){return staffErrorResponse(e)}
}
export async function POST(req:Request){
 try{
  const {key,action,id,join}=await req.json()
  const {client,user}=await patrolAccess(req,{minimumRole:action==='coordinate'?'approver':'operator'})
  if(action==='checking'||action==='fighting'){
   const {data,error}=await client.from('fire_missions').update({status:action,updated_at:new Date().toISOString()}).eq('id',id).eq('owner_id',user.id).in('status',action==='checking'?['accepted']:['accepted','checking']).select('id').maybeSingle()
   if(error)throw error
   return data?reply({id}):bad('สถานะเปลี่ยนแล้ว กรุณาโหลดใหม่')
  }
  if(typeof key!=='string'||key.length>240)return bad('กรุณาเลือกเหตุอีกครั้ง')
  const t=await resolve(client,key)
  if(!t||eventKey(t)!==key)return bad('ไม่พบเหตุในรายการปัจจุบัน กรุณาโหลดใหม่')
  if(action==='coordinate'&&permission(t,false)==='coordinate'){
   const {error}=await client.from('fire_coordination').upsert({event_key:key,approved_by:user.id,approved_at:new Date().toISOString()})
   if(error)throw error
   return reply({ok:true})
  }
  const {data:approved}=await client.from('fire_coordination').select('event_key').eq('event_key',key).maybeSingle()
  if(action!=='claim'||permission(t,!!approved)!=='allow')return bad('จุดนอกเขตยังไม่เปิดรับภารกิจ')
  const {data:others,error:lookup}=await client.from('fire_missions').select('id,owner_id,status').eq('event_key',key)
  if(lookup)throw lookup
  const mine=others.find(m=>m.owner_id===user.id)
  if(mine)return ['done','clear'].includes(mine.status)?bad('ปิดภารกิจของคุณแล้ว'):reply({id:mine.id})
  if(others.length&&!join)return reply({confirm:true})
  const v=locate(t,zones)
  const {data,error}=await client.from('fire_missions').insert({event_key:key,owner_id:user.id,target:t,lat:t.lat,lng:t.lng,source:t.source,area:v&&assessment(t.lat,t.lng).inside?villageName(v):assessment(t.lat,t.lng).inside?'บ่อหลวง':'นอกเขต · ประสานแล้ว'}).select('id').single()
  if(error)return bad('รับภารกิจไม่ได้ กรุณาโหลดรายการอีกครั้ง')
  return reply(data)
 }catch(e){return staffErrorResponse(e)}
}
