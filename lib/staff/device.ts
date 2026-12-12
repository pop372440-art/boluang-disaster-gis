import {createHash} from 'node:crypto'
import {authenticateStaff,StaffAuthError,staffServerClient,type StaffRole} from './security'
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
export const cookieName='__Host-patrol'
export async function patrolAccess(req:Request,options:{minimumRole?:StaffRole}={}){
 const id=req.headers.get('x-patrol-device')
 if(!id)return {...await authenticateStaff(req,options),device:false}
 const token=req.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)
 const denied=new StaffAuthError(403,'DEVICE_DISABLED','สิทธิ์เครื่องหมดอายุหรือถูกยกเลิก โปรดติดต่อศูนย์')
 if(!token||!/^[0-9a-f]{64}$/.test(token)||!/^[0-9a-f-]{36}$/.test(id))throw denied
 if(options.minimumRole&&options.minimumRole!=='operator')throw new StaffAuthError(403,'ROLE_FORBIDDEN','เฉพาะเจ้าหน้าที่')
 const client=staffServerClient()
 const {data,error}=await client.from('patrol_devices').select('id,leader').eq('id',id).eq('token_hash',digest(token)).is('revoked_at',null).maybeSingle()
 if(error)throw new StaffAuthError(503,'DEVICE_UNAVAILABLE','ตรวจสิทธิ์ไม่ได้ชั่วคราว')
 if(!data)throw denied
 return {client,user:{id:String(data.id),user_metadata:{full_name:String(data.leader),name:''}},role:'operator' as const,device:true}
}
