import {permitted,mayWork} from '@/lib/case-access'
import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {history} from '@/lib/gis-history'

export async function POST(req:Request){
 try{
 const form=await req.formData(),read=(key:string)=>String(form.get(key)||'').trim()
 const list=read('action')==='list',trial=read('trial')==='true',id=read('id')
 const {client,user,actor}=await authenticateStaff(req,{minimumRole:trial?'admin':list?'viewer':'operator'})
 const bad=()=>Response.json({error:'ตรวจสอบข้อมูลและขนาดภาพอีกครั้ง'},{status:400})
 if(actor.role==='viewer')return Response.json({error:'ข้อมูลจำกัดสิทธิ์'},{status:403})
 if(!/^[a-f0-9-]{36}$/i.test(id))return bad()
 if(!trial&&!(await permitted(client,user,[id])).has(id))return bad()
 if(!trial&&!list&&!await mayWork(client,actor,id,user.id))return bad()
 const parent=await client.from(trial?'gis_report_trials':'boluang_disaster_reports').select('created_at').eq('id',id).single()
 if(!parent.data)return bad()
 if(list)return Response.json({events:[{title:'รับเรื่องแล้ว',time:parent.data.created_at},...await history(client,id,trial,true)]},{headers:{'Cache-Control':'no-store'}})
 const step=read('step'),private_note=read('private'),public_note=read('public')
 const valid=(s:string)=>step==='มอบหมายงาน'?['assigned','received'].includes(s):step==='ผลรอตรวจรับ'?['pending','pending_approval'].includes(s):step==='ระหว่างดำเนินการ'&&['working','in_progress'].includes(s)
 if(trial){
 const latest=await client.from('gis_dispatch_orders').select('trial_stage').eq('trial_id',id).order('revision',{ascending:false}).limit(1)
 if(!valid(latest.data?.[0]?.trial_stage))return bad()
 }else{
 const report=await client.from('boluang_disaster_reports').select('workflow_state').eq('id',id).single()
 if(!valid(report.data?.workflow_state))return bad()
 }
 if(private_note.length>1000||public_note.length>600)return bad()
 const files=form.getAll('photo')
 if(files.length>2)return bad()
 const rows=[]
 for(const file of files.length?files:[null]){
 let photo=null
 if(file instanceof File&&file.size){
 if(file.size>1200000||file.type!=='image/jpeg')return bad()
 const bytes=Buffer.from(await file.arrayBuffer())
 if(bytes.readUInt16BE(0)!==0xffd8)return bad()
 photo=bytes.toString('base64')
 }
 if(!private_note&&!public_note&&!photo)return bad()
 rows.push({[trial?'trial_id':'report_id']:id,actor:user.id,step,private_note:rows.length?'':private_note,public_note:rows.length?'':public_note,photo,show_photo:!!photo&&read('publish')==='yes'})
 }
 const {error}=await client.from('gis_progress_notes').insert(rows)
 if(error)throw error
 return Response.json({ok:true})
 }catch(e){return staffErrorResponse(e)}
}
