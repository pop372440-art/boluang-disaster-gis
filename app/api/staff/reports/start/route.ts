import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {permitted,mayWork} from '@/lib/case-access'
export async function POST(req:Request){
 try{
 const {client,user,role,actor,ipHash,sessionHash}=await authenticateStaff(req,{minimumRole:'operator'})
 const {id,revision,withNote}=await req.json()
 const stale=()=>Response.json({error:'สถานะหรือคำสั่งเปลี่ยน กรุณารีเฟรช'},{status:409})
 if(typeof id!=='string'||!Number.isSafeInteger(revision)||!(await permitted(client,user,[id])).has(id))return stale()
 if(!await mayWork(client,actor,id,user.id))return stale()
 const last=await client.from('gis_dispatch_orders').select('revision,routing_only').eq('report_id',id).order('revision',{ascending:false}).limit(1)
 if(last.data?.[0]?.routing_only||last.data?.[0]?.revision!==revision)return stale()
 const change=await client.from('boluang_disaster_reports').update({workflow_state:'in_progress',status:'กำลังดำเนินการ',last_modified_at:new Date().toISOString(),last_modified_by:user.id,last_modified_role:role,last_ip_hash:ipHash,last_session_hash:sessionHash}).eq('id',id).eq('workflow_state','received').select('id').maybeSingle()
 if(change.error)throw change.error
 if(!change.data)return stale()
 if(withNote)return Response.json({ok:true})
 const note=await client.from('gis_progress_notes').insert({report_id:id,step:'รับงาน',actor:user.id,private_note:'',public_note:'เจ้าหน้าที่เริ่มดำเนินการแล้ว',show_photo:false})
 return Response.json({ok:true,warning:note.error?'เริ่มงานแล้ว แต่เพิ่มประวัติ QR ไม่สำเร็จ':null})
 }catch(e){return staffErrorResponse(e)}
}
