import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {VIP_ID,groupName,pairingCode} from '@/lib/environment/vip'
export async function POST(req:Request){
 try{
 const {client}=await authenticateStaff(req,{minimumRole:'admin'})
 const {data,error}=await client.from('line_group_destinations').select('line_target_id,active').eq('id',VIP_ID).maybeSingle()
 if(error)throw error
 const headers={'Cache-Control':'private, no-store'}
 if(data){
 const name=!data.active&&await groupName(data.line_target_id)
 return Response.json({status:name?'เชื่อมต่อแล้ว · '+name:'ตรวจสอบกลุ่มไม่ได้ กรุณาตรวจสอบชื่อและสมาชิกบอต'},{headers})
 }
 const info=await fetch('https://api.line.me/v2/bot/info',{headers:{Authorization:'Bearer '+process.env.LINE_CHANNEL_ACCESS_TOKEN},cache:'no-store',redirect:'error'})
 if(!info.ok)throw Error()
 const bot=await info.json()
 return Response.json({status:'เชิญ '+bot.displayName+' ('+bot.basicId+') เข้ากลุ่ม VIP เทศบาลตำบลบ่อหลวง แล้วส่งรหัสนี้ในกลุ่มภายใน 10 นาที จากนั้นกดตรวจสอบอีกครั้ง',code:pairingCode(Date.now()+600000)},{headers})
 }catch(e){return staffErrorResponse(e)}
}