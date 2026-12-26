import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {departments} from '@/lib/gis-dispatch'
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const bad=()=>reply({error:'ข้อมูลไม่ถูกต้องหรือเรื่องนี้ปิดแล้ว'},400)
export async function POST(req:Request){
 try{
  const b=await req.json()
  const {client,user}=await authenticateStaff(req,{minimumRole:b.action==='clear'?'admin':b.action==='list'?'viewer':'approver'})
  const trial=b.trial===true
  const key=trial?'trial_id':'report_id'
  if(b.action==='list'){
   const tests=trial?await client.from('gis_report_trials').select('*').order('created_at',{ascending:false}).limit(100):{data:[],error:null}
   if(tests.error)throw tests.error
   const ids:string[]=trial?tests.data!.map(t=>t.id):b.ids
   if(!Array.isArray(ids)||ids.length>500||ids.some(x=>typeof x!=='string'||!/^[-0-9a-f]{36}$/i.test(x)))return bad()
   const orders=[]
   for(let i=0;i<ids.length;i+=60){
    for(let start=0;;start+=500){
     const {data,error}=await client.from('gis_dispatch_orders').select('report_id,trial_id,department,partners,instruction,revision,created_at').in(key,ids.slice(i,i+60)).order('revision',{ascending:false}).order('id').range(start,start+499)
     if(error)throw error
     orders.push(...data)
     if(data.length<500)break
    }
   }
   return reply({tests:tests.data,orders})
  }
  if(typeof b.id!=='string'||!/^[-0-9a-f]{36}$/i.test(b.id))return bad()
  if(b.action==='clear'&&trial){
   const {error}=await client.from('gis_report_trials').delete().eq('id',b.id)
   if(error)throw error
   return reply({ok:true})
  }
  if(b.action!=='assign'||!departments.includes(b.department)||!Array.isArray(b.partners)||b.partners.length>5||b.partners.some((x:string)=>!departments.includes(x)||x===b.department)||typeof b.instruction!=='string'||!b.instruction.trim()||b.instruction.length>500||!Number.isSafeInteger(b.revision)||b.revision<1)return bad()
  const lookup=client.from(trial?'gis_report_trials':'boluang_disaster_reports').select('id').eq('id',b.id)
  if(!trial)lookup.in('workflow_state',['received','in_progress'])
  const found=await lookup.maybeSingle()
  if(found.error||!found.data)return bad()
  const last=await client.from('gis_dispatch_orders').select('revision').eq(key,b.id).order('revision',{ascending:false}).limit(1)
  if(last.error)throw last.error
  if((last.data[0]?.revision??0)+1!==b.revision)return reply({error:'มีคำสั่งใหม่ กรุณารีเฟรช'},409)
  const {error}=await client.from('gis_dispatch_orders').insert({[key]:b.id,actor:user.id,department:b.department,partners:[...new Set(b.partners)],instruction:b.instruction.trim(),revision:b.revision})
  if(error)throw error
  return reply({ok:true})
 }catch(e){return staffErrorResponse(e)}
}