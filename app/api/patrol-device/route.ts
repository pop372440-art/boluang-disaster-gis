import {randomBytes} from 'node:crypto'
import {NextResponse} from 'next/server'
import {authenticateStaff,staffErrorResponse,staffServerClient} from '@/lib/staff/security'
import {cookieName,digest} from '@/lib/staff/device'

const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const bad=(error:string)=>reply({error},400)
export async function GET(req:Request){
 try{
  const {client}=await authenticateStaff(req,{minimumRole:'admin'})
  const {data,error}=await client.from('patrol_devices').select('id,leader,moo,activated_at,expires_at,issued_at').is('revoked_at',null).or('activated_at.not.is.null,expires_at.gt.'+new Date().toISOString()).order('issued_at',{ascending:false})
  if(error)throw error
  return reply({data})
 }catch(e){return staffErrorResponse(e)}
}
export async function POST(req:Request){
 try{
  if(req.headers.get('origin')!==(new URL(req.url).protocol+'//'+req.headers.get('host'))||!req.headers.get('content-type')?.startsWith('application/json'))return bad('กรุณาเปิดจากหน้าเว็บโดยตรง')
  const input=await req.json()
  if(input.action==='activate'){
   const code=String(input.code).toLowerCase().replace(/[-\s]/g,'')
   if(!/^[a-f0-9]{16}$/.test(code))return bad('กรอกรหัส 16 ตัว')
   const token=randomBytes(32).toString('hex'),now=new Date().toISOString()
   const {data,error}=await staffServerClient().from('patrol_devices')
    .update({code_hash:null,token_hash:digest(token),activated_at:now})
    .eq('code_hash',digest(code)).is('revoked_at',null).is('activated_at',null).gt('expires_at',now)
    .select('id,leader,moo').maybeSingle()
   if(error)throw error
   if(!data)return bad('รหัสไม่ถูกต้อง หมดอายุ หรือถูกใช้แล้ว')
   const res=reply(data)
   res.cookies.set(cookieName,token,{httpOnly:true,secure:true,sameSite:'strict',path:'/',maxAge:365*86400})
   return res
  }
  const {client,user}=await authenticateStaff(req,{minimumRole:'admin'})
  if(input.action==='revoke'){
   const {error}=await client.from('patrol_devices').update({revoked_at:new Date().toISOString(),revoked_by:user.id,code_hash:null,token_hash:null}).eq('id',input.id).is('revoked_at',null)
   if(error)throw error
   return reply({ok:true})
  }
  const leader=String(input.leader||'').trim(),moo=Number(input.moo)
  if(input.action!=='issue'||!leader||leader.length>100||!Number.isInteger(moo)||moo<1||moo>13)return bad('ตรวจชื่อและหมู่บ้าน')
  const code=randomBytes(8).toString('hex')
  const {error}=await client.from('patrol_devices').insert({leader,moo,issued_by:user.id,code_hash:digest(code)})
  if(error)throw error
  return reply({code:code.match(/.{4}/g)?.join('-')})
 }catch(e){return staffErrorResponse(e)}
}
