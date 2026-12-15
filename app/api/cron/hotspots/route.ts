import {after} from 'next/server'
import {timingSafeEqual} from 'node:crypto'
import {staffServerClient} from '@/lib/staff/security'
import {columns,deliver,notifyClaims,storeRows,zones} from '@/lib/hotspot/server'
import {fromFeed,maxAge,record,type Observation} from '@/lib/hotspot/record'
import {base} from '@/lib/hotspot/notify'
export const maxDuration=60
export async function POST(req:Request){
 const key=Buffer.from(req.headers.get('authorization')||'')
 if(key.length!==79)return new Response(null,{status:401})
 const db=staffServerClient()
 const {data:config}=await db.from('satellite_monitor').select('secret,active_since').single()
 if(!config||!timingSafeEqual(key,Buffer.from('Bearer '+config.secret)))return new Response(null,{status:401})
 after(()=>notifyClaims(db))
 let state='unavailable',added=0
 try{
  const res=await fetch(base+'/api/environment/summary?monitor='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(30000)})
  const {fire,sources}=await res.json()
  if(res.ok&&fire?.state==='ready'&&Array.isArray(fire.hotspots)&&fire.quality?.state==='fresh'){
   const rows:Observation[]=[]
   let skipped=0
   for(const item of fire.hotspots){
    try{
     const r=record(fromFeed(item),zones)
     if(r.eligible&&Date.parse(r.observed_at)>=Date.parse(config.active_since))rows.push(r)
    }catch{skipped++}
   }
   added=(await storeRows(db,rows,String(sources?.fire?.source||'ข้อมูลดาวเทียม').split(' (')[0],null)).length
   state=skipped?'partial':'ready'
  }
 }catch{state='unavailable'}
 const {data,error}=await db.from('satellite_reports').select(columns).eq('eligible',true).eq('staff_watch',false).is('sent_at',null).gte('observed_at',new Date(Date.now()-maxAge).toISOString()).order('last_attempt',{nullsFirst:true}).limit(10)
 if(error)state='database_error'
 const sent=await deliver(db,data||[])
 if((data?.length||0)>sent)state+=':line_pending'
 await db.from('satellite_monitor').update({checked_at:new Date().toISOString(),state}).eq('singleton',true)
 return Response.json({state,added,sent})
}
