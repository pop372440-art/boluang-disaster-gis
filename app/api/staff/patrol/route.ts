import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {matchesGroup,patrolText} from '@/lib/staff/patrol'
import sharp from 'sharp'

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}})
const bad=(error:string)=>json({error},400)
export async function GET(req:Request){
 try{
  const {client,role}=await authenticateStaff(req)
  const params=new URL(req.url).searchParams
  const id=params.get('photo')
  if(id){
   const {data}=await client.from('fire_patrols').select('photo').eq('id',id).single()
   return data?json(data):bad('ไม่พบภาพ')
  }
  const offset=Math.max(0,Number(params.get('offset'))||0)
  const {data,error,count}=await client.from('fire_patrols').select('id,leader,area,team_size,lat,lng,occurred_at,result,obstacles,fire_sent,village_sent',{count:'exact'}).order('occurred_at',{ascending:false}).order('id').range(offset,offset+9)
  if(error)throw error
  return json({data,count,role})
 }catch(e){return staffErrorResponse(e)}
}
export async function POST(req:Request){
 try{
  const {client,user}=await authenticateStaff(req,{minimumRole:'operator'})
  const f=await req.formData()
  const get=(key:string)=>String(f.get(key)??'').trim()
  const leader=get('leader'), area=get('area'), result=get('result'), obstacles=get('obstacles')
  const lat=Number(get('lat')),lng=Number(get('lng')),team_size=Number(get('team_size'))
  const date=new Date(get('time')+':00+07:00')
  if(!leader||!area||!result||!obstacles||leader.length>300||area.length>200||result.length>1200||obstacles.length>600||
    !get('lat')||!get('lng')||!(lat>=-90&&lat<=90&&lng>=-180&&lng<=180)||!Number.isInteger(team_size)||team_size<1||team_size>9999||
    !Number.isFinite(date.valueOf())||date.valueOf()>Date.now()+60000)return bad('ตรวจข้อมูล เวลา และพิกัดอีกครั้ง')
  const file=f.get('photo')
  if(!(file instanceof File)||file.size>3500000||!file.size)return bad('กรุณาแนบรูปภาพไม่เกิน 3.5 MB')
  let photo:string
  try{
   const src=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:36000000})
   if(!['jpeg','png','webp'].includes((await src.metadata()).format??''))return bad('ใช้ไฟล์ JPG PNG หรือ WebP')
   photo=(await src.rotate().resize(1440,1440,{fit:'inside',withoutEnlargement:true}).jpeg({quality:80}).toBuffer()).toString('base64')
  }catch{return bad('อ่านภาพไม่ได้')}
  const {error}=await client.from('fire_patrols').insert({leader,area,result,obstacles,team_size,lat,lng,occurred_at:date.toISOString(),photo,created_by:user.id})
  if(error)throw error
  return json({ok:true})
 }catch(e){return staffErrorResponse(e)}
}
export async function PATCH(req:Request){
 try{
  const {client,user}=await authenticateStaff(req,{minimumRole:'approver'})
  const {id,channel}=await req.json()
  if(channel!=='fire'&&channel!=='village')return bad('ไม่พบกลุ่ม')
  const {data:p}=await client.from('fire_patrols').select('*').eq('id',id).single()
  if(!p)return bad('ไม่พบรายงาน')
  const sent=channel+'_sent'
  if(p[sent])return json({ok:true})
  const token=process.env.LINE_CHANNEL_ACCESS_TOKEN
  if(!token)return bad('ยังไม่ได้ตั้งค่า LINE')
  const {data:rows}=await client.from('line_group_destinations').select('line_target_id').eq('target_type','group').eq('active',true)
  const headers={Authorization:'Bearer '+token}
  const targets=await Promise.all((rows??[]).map(async row=>{
    const target=row.line_target_id
    const r=await fetch('https://api.line.me/v2/bot/group/'+encodeURIComponent(target)+'/summary',{headers,cache:'no-store',signal:AbortSignal.timeout(5000)}).catch(()=>null)
    return r?.ok&&matchesGroup((await r.json()).groupName??'',channel)?target:null
  }))
  const ids=[...new Set(targets.filter(Boolean))]
  if(ids.length!==1)return bad('ยืนยันชื่อกลุ่ม LINE ไม่ได้หรือชื่อซ้ำ กรุณาตรวจชื่อและการลงทะเบียนบอต')
  const r=await fetch('https://api.line.me/v2/bot/message/push',{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Line-Retry-Key':p[channel+'_key']},body:JSON.stringify({to:ids[0],messages:[{type:'text',text:patrolText(p,channel)}]}),signal:AbortSignal.timeout(10000)})
  if(!r.ok&&!(r.status===409&&r.headers.has('x-line-accepted-request-id')))return bad('LINE ไม่รับข้อความ กรุณาตรวจสิทธิ์และโควตา')
  const {error}=await client.from('fire_patrols').update({[sent]:new Date().toISOString(),[channel+'_by']:user.id}).eq('id',id).is(sent,null)
  if(error)return bad('LINE รับข้อความแล้ว แต่บันทึกสถานะไม่ได้ กรุณาตรวจกลุ่มก่อนส่งซ้ำ')
  return json({ok:true})
 }catch(e){return staffErrorResponse(e)}
}
