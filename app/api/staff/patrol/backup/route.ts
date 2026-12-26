import {authenticateStaff} from '@/lib/staff/security'
import {createHash} from 'node:crypto'
const reply=(status:number,data:unknown={ok:false})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const excluded=new Set(['41bb9f9a-98c1-4c16-8900-6a7e134f9a3a','ad0b9fc4-0c94-4dd2-8e90-69052fc1ce7b','22abc5e4-8b3e-497d-ae86-79a16668d6da','d34f2cc7-3986-4bbf-8d23-719294ce61dd','c14e6eec-2499-45cf-8d69-fad7cc422f35'])
export async function POST(req:Request){
 const staff=await authenticateStaff(req,{minimumRole:'operator'}).catch(()=>null)
 if(!staff||!['operator','admin'].includes(staff.role)||!staff.user.email||!process.env.PATROL_REVIEW_EMAILS?.split(',').map(s=>s.trim()).includes(staff.user.email))return reply(403)
 try{
  const {id,action,decisions}=await req.json()
  if(typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||excluded.has(id)||!['review','approve'].includes(action)||!Array.isArray(decisions))return reply(400)
  const approve=action==='approve'
  if(approve?(decisions.length<1||decisions.length>5||!decisions.some(d=>d.approved===true)||decisions.some((d,i)=>d.index!==i||typeof d.approved!=='boolean'||typeof d.digest!=='string'||!/^[a-f0-9]{64}$/.test(d.digest))):decisions.length)return reply(400)
  const key=process.env.SUPABASE_SECRET_KEY
  if(!key)return reply(503)
  const patrol=await fetch(`https://uvtjjhvvtaswzhwhowlj.supabase.co/rest/v1/fire_patrols?select=id,occurred_at,lat,lng,result,damage_rai&id=eq.${id}&limit=1`,{
   headers:{apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},cache:'no-store',redirect:'error'
  })
  if(!patrol.ok)return reply(503)
  const rows=await patrol.json()
  if(rows.length!==1||rows[0].id!==id)return reply(404)
  if(!['ไม่พบเหตุ','พบกลุ่มควัน','พบไฟป่า','อยู่ระหว่างควบคุมเพลิง','ควบคุมเพลิงได้แล้ว','ขอสนับสนุนกำลังเพิ่มเติม','เสร็จสิ้นการตรวจ'].includes(rows[0].result))return reply(409)
  const url=process.env.PATROL_BACKUP_URL||(process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}/api/backup` : undefined),secret=process.env.PATROL_BACKUP_TOKEN
  if(!url||!secret||new URL(url).protocol!=='https:')return reply(503)
  // The private worker must verify both staff accounts, ACLs, exact CSV row,
  // eligibility and all current image digests before any Drive write.
  const result=await fetch(url,{method:'POST',cache:'no-store',redirect:'error',
   headers:{...(!process.env.PATROL_BACKUP_URL&&process.env.VERCEL_AUTOMATION_BYPASS_SECRET?{'x-vercel-protection-bypass':process.env.VERCEL_AUTOMATION_BYPASS_SECRET}:{}),Authorization:'Bearer '+secret,'Content-Type':'application/json'},
   body:JSON.stringify({id,action,reviewer:staff.user.id,decisions:decisions.map(({index,digest,approved})=>({index,digest,approved}))})})
  if(result.status===409)return reply(409)
  if(!result.ok)return reply(502)
  const data=await result.json()
  if(data.id!==id||data.eligible!==true||data.aclVerified!==true||data.csvVerified!==true)return reply(409)
  if(approve){
   const accepted=decisions.filter(d=>d.approved).map(d=>d.digest)
   if(data.pdfVerified!==true||JSON.stringify(data.verifiedDigests)!==JSON.stringify(accepted))return reply(409)
   return reply(200,{verified:true})
  }
  if(!Array.isArray(data.images)||!data.images.length||data.images.length>5)return reply(409)
  const photos=data.images.map((jpeg:string,index:number)=>{
   if(typeof jpeg!=='string'||!jpeg.startsWith('/9j/')||Buffer.from(jpeg,'base64').toString('base64')!==jpeg)throw Error()
   return {index,jpeg,digest:createHash('sha256').update(Buffer.from(jpeg,'base64')).digest('hex')}
  })
  return reply(200,{photos})
 }catch{return reply(502)}
}
