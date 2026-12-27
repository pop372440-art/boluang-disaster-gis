import {permitted,assignedTo} from '@/lib/case-access'
import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {rights} from '@/lib/case-policy'
import {departments,transitions,suggest} from '@/lib/gis-dispatch'
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const bad=()=>reply({error:'ข้อมูลไม่ถูกต้องหรือเรื่องนี้ปิดแล้ว'},400)
export async function POST(req:Request){
 try{
  const b=await req.json()
  const {client,user,actor}=await authenticateStaff(req,{minimumRole:b.trial===true||b.action==='clear'||b.action==='archiveTest'?'admin':'viewer'})
  if(b.action==='archiveTest'){
   if(b.trial!==false||typeof b.id!=='string'||!/^[-a-f0-9]{36}$/i.test(b.id)||b.confirm!==b.id.slice(-6))return bad()
   const check=await client.from('gis_live_reports').select('id,risk_type').eq('id',b.id).eq('workflow_state','closed').maybeSingle()
   if(check.error)throw check.error
   if(!check.data)return reply({error:'ไม่พบรายการปิดงานที่ยกเลิกได้'},409)
   const saved=await client.from('gis_test_archive').insert({report_id:b.id,actor:user.id,reason:'Admin confirmed field test'})
   if(saved.error)throw saved.error
   return reply({ok:true})
  }
  const trial=b.trial===true
  const key=trial?'trial_id':'report_id'
  if(b.action==='list'){
   const tests=trial?await client.from('gis_report_trials').select('id,created_at,risk_type,village_name,severity_level,reporter_role,description').order('created_at',{ascending:false}).limit(100):{data:[],error:null}
   if(tests.error)throw tests.error
   let ids:string[]=trial?tests.data!.map(t=>t.id):b.ids
   if(!Array.isArray(ids)||ids.length>500||ids.some(x=>typeof x!=='string'||!/^[-0-9a-f]{36}$/i.test(x)))return bad()
   if(!trial)ids=Array.from(await permitted(client,user,ids))
   const orders=[];const instructions=[]
   for(let i=0;i<ids.length;i+=60){
    if(!trial&&actor.role!=='viewer'){
     const notes=await client.from('gis_case_instructions').select('report_id,message,created_at,assignee,department').in('report_id',ids.slice(i,i+60)).order('created_at',{ascending:false})
     if(notes.error)throw notes.error
     instructions.push(...notes.data.map(({assignee,...n})=>({...n,assigned:!!assignee,mine:assignee===user.id})))
    }
    for(let start=0;;start+=500){
     const {data,error}=await client.from('gis_dispatch_orders').select('report_id,trial_id,routing_only,trial_stage,department,partners,instruction,revision,created_at').in(key,ids.slice(i,i+60)).order('revision',{ascending:false}).order('id').range(start,start+499)
     if(error)throw error
     orders.push(...data)
     if(data.length<500)break
    }
   }
   return reply({tests:tests.data,instructions,orders:actor.role==='viewer'?orders.map(o=>({...o,instruction:''})):orders})
  }
  if(typeof b.id!=='string'||!/^[-0-9a-f]{36}$/i.test(b.id))return bad()
  if(b.action==='clear'&&trial){
   const {error}=await client.from('gis_report_trials').delete().eq('id',b.id)
   if(error)throw error
   return reply({ok:true})
  }
  if(b.action==='stage'&&trial){
   const {data,error}=await client.from('gis_dispatch_orders').select('department,partners,revision,trial_stage,routing_only').eq('trial_id',b.id).order('revision',{ascending:false}).limit(1)
   if(error)throw error
   const last=data[0]
   if(!last||last.routing_only||last.revision+1!==b.revision||!transitions(last.trial_stage||'assigned').includes(b.stage)||typeof b.note!=='string'||!b.note.trim()||b.note.length>500)return bad()
   const saved=await client.from('gis_dispatch_orders').insert({trial_id:b.id,actor:user.id,department:last.department,partners:last.partners,revision:b.revision,trial_stage:b.stage,instruction:b.note.trim()})
   if(saved.error)return reply({error:'บันทึกไม่ได้ กรุณารีเฟรช'},409)
   return reply({ok:true})
  }
  if(!trial&&['direct','roster','delegate'].includes(b.action)){
   if((b.action==='direct'&&(typeof b.message!=='string'||!b.message.trim()||b.message.length>500))||!(await permitted(client,user,[b.id])).has(b.id))return bad()
   const r=await client.from('gis_live_reports').select('risk_type').eq('id',b.id).neq('workflow_state','closed').single()
   const order=await client.from('gis_dispatch_orders').select('department').eq('report_id',b.id).order('revision',{ascending:false}).limit(1)
   if(!r.data||order.error||!rights(actor,order.data?.[0]?.department||suggest(r.data.risk_type)).direct)return bad()
   if(b.action!=='direct'){
    const department=order.data?.[0]?.department||suggest(r.data.risk_type)
    if(actor.role!=='approver'||(actor.unit&&actor.unit!==department)||!departments.includes(department))return bad()
    const staff=await client.rpc('gis_unit_staff',{unit_name:department})
    if(staff.error)throw staff.error
    if(b.action==='roster')return reply({people:staff.data})
    const person=staff.data.find((p:{uid:string})=>p.uid===b.assignee)
    if(!person)return bad()
    const result=await client.from('gis_case_instructions').insert({report_id:b.id,actor:user.id,department,assignee:person.uid,message:'มอบหมายให้ '+person.label})
    if(result.error)throw result.error
    return reply({ok:true})
   }
   const save=await client.from('gis_case_instructions').insert({report_id:b.id,actor:user.id,message:b.message.trim()})
   if(save.error)throw save.error
   return reply({ok:true})
  }
  if(!['assign','route'].includes(b.action)||!departments.includes(b.department)||!Array.isArray(b.partners)||b.partners.length>5||b.partners.some((x:string)=>!departments.includes(x)||x===b.department)||typeof b.instruction!=='string'||!b.instruction.trim()||b.instruction.length>500||!Number.isSafeInteger(b.revision)||b.revision<1)return bad()
  if(!trial&&!(await permitted(client,user,[b.id])).has(b.id))return bad()
  const lookup=client.from(trial?'gis_report_trials':'boluang_disaster_reports').select('id,risk_type').eq('id',b.id)
  if(!trial)lookup.eq('workflow_state','received')
  const found=await lookup.maybeSingle()
  if(found.error||!found.data)return bad()
  const last=await client.from('gis_dispatch_orders').select('revision,trial_stage,routing_only,department,partners').eq(key,b.id).order('revision',{ascending:false}).limit(1)
  if(last.error)throw last.error
  if(!trial){
   const prev=last.data[0]
   const owner=prev?.department||suggest(found.data.risk_type)
   const auth=rights(actor,owner)
   if(b.action==='route'?!auth.route:(!auth.work||(!auth.route&&b.department!==owner)))return bad()
   if(b.action==='assign'&&actor.role==='operator'){
    if(!await assignedTo(client,b.id,owner,user.id))return bad()
    b.partners=prev?.partners||[]
   }
  }
  if(last.data.length&&!last.data[0].routing_only)return reply({error:'รับเรื่องแล้ว กรุณารีเฟรชรายการ'},409)
  if((last.data[0]?.revision??0)+1!==b.revision)return reply({error:'มีคำสั่งใหม่ กรุณารีเฟรช'},409)
  const {error}=await client.from('gis_dispatch_orders').insert({routing_only:b.action==='route',trial_stage:trial?'assigned':null,[key]:b.id,actor:user.id,department:b.department,partners:[...new Set(b.partners)],instruction:b.instruction.trim(),revision:b.revision})
  if(error)throw error
  return reply({ok:true})
 }catch(e){return staffErrorResponse(e)}
}
