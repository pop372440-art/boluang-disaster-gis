import {permitted} from '@/lib/case-access'
import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {history} from '@/lib/gis-history'

export async function POST(req:Request){
 try{
 const form=await req.formData(),read=(key:string)=>String(form.get(key)||'').trim()
 const list=read('action')==='list',trial=read('trial')==='true',id=read('id')
 const {client,user}=await authenticateStaff(req,{minimumRole:trial?'admin':list?'viewer':'operator'})
 const bad=()=>Response.json({error:'ตรวจสอบข้อมูลและขนาดภาพอีกครั้ง'},{status:400})
 if(!/^[a-f0-9-]{36}$/i.test(id))return bad()
 if(!trial&&!(await permitted(client,user,[id])).has(id))return bad()
 const parent=await client.from(trial?'gis_report_trials':'boluang_disaster_reports').select('created_at').eq('id',id).single()
 if(!parent.data)return bad()
 if(list)return Response.json({events:[{title:'รับเรื่องแล้ว',time:parent.data.created_at},...await history(client,id,trial,true)]},{headers:{'Cache-Control':'no-store'}})
 const step=read('step'),private_note=read('private'),public_note=read('public'),file=form.get('photo')
 if(trial){
 const latest=await client.from('gis_dispatch_orders').select('trial_stage').eq('trial_id',id).order('revision',{ascending:false}).limit(1)
 if(latest.data?.[0]?.trial_stage!=='working')return bad()
 }else{
 const report=await client.from('boluang_disaster_reports').select('workflow_state').eq('id',id).single()
 if(report.data?.workflow_state!=='in_progress')return bad()
 }
 if(step!=='ระหว่างดำเนินการ'||private_note.length>1000||public_note.length>600)return bad()
 let photo=null
 if(file instanceof File&&file.size){
 if(file.size>1200000||file.type!=='image/jpeg')return bad()
 const bytes=Buffer.from(await file.arrayBuffer())
 if(bytes.readUInt16BE(0)!==0xffd8)return bad()
 photo=bytes.toString('base64')
 }
 if(!private_note&&!public_note&&!photo)return bad()
 const {error}=await client.from('gis_progress_notes').insert({[trial?'trial_id':'report_id']:id,actor:user.id,step,private_note,public_note,photo,show_photo:!!photo&&read('publish')==='yes'})
 if(error)throw error
 return Response.json({ok:true})
 }catch(e){return staffErrorResponse(e)}
}