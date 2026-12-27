const samples=['41bb9f9a-98c1-4c16-8900-6a7e134f9a3a','ad0b9fc4-0c94-4dd2-8e90-69052fc1ce7b']
const excluded='('+samples.join(',')+')'
import {parseOp,drone} from '@/lib/staff/operation'
import {patrolAccess} from '@/lib/staff/device'
import {nearby,outcome} from '@/lib/staff/missions'
import {assessment} from '@/lib/hotspot/boundary'
import {isTestReport} from '@/lib/gis/patrol-location'
import {imageMessage} from '@/lib/staff/patrol-image'
import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {matchesGroup,patrolCard,readFields,type Patrol} from '@/lib/staff/patrol'
import sharp from 'sharp'

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}})
const bad=(error:string)=>json({error},400)
export async function GET(req:Request){
 try{
  const {client,role,user,device}=await patrolAccess(req)
  const params=new URL(req.url).searchParams
  if(params.has('roster')){
   if(role==='viewer')return bad('ไม่มีสิทธิ์')
   const moo=device?(await client.from('patrol_devices').select('moo').eq('id',user.id).single()).data?.moo:Number(params.get('roster'))
   if(!Number.isInteger(moo)||moo<1||moo>13)return bad('ตรวจหมู่บ้าน')
   const {data,error}=await client.from('patrol_roster').select('id,label').eq('active',true).eq('moo',moo).order('label')
   if(error)throw error
   return json({moo,rows:data})
  }
  if(params.has('day')||params.has('album')){
   if(device||!['admin','approver','operator'].includes(role))return bad('ไม่มีสิทธิ์')
   const pid=params.get('album')
   if(pid){
    const {data,error}=await client.rpc('patrol_image_part',{pid,idx:Number(params.get('index'))})
    if(error)throw error
    return json({photo:data})
   }
   const day=params.get('day')||''
   if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return bad('ตรวจวันที่')
   const start=new Date(day+'T00:00:00+07:00')
   const off=Math.max(0,Number(params.get('skip'))||0)
   const {data,error}=await client.from('fire_patrols').select('id,occurred_at,area,leader,team_size,result,obstacles,damage_rai,lat,lng,patrol_shifts(moo,started_at,ended_at,members)').not('id','in',excluded).gte('occurred_at',start.toISOString()).lt('occurred_at',new Date(+start+86400000).toISOString()).order('occurred_at').order('id').range(off,off+99)
   if(error)throw error
   return json({rows:data})
  }
  if(params.get('mode')==='targets'){
   const {data,error}=await client.from('boluang_disaster_reports')
    .select('id,latitude,longitude,risk_type,created_at,reporter_name,description,image_url')
    .in('workflow_state',['received','in_progress']).order('created_at',{ascending:false}).limit(500)
   if(error)throw error
   return json({targets:(data??[]).filter(r=>/ไฟ|หมอกควัน|ฝุ่น|PM2/i.test(r.risk_type)).map(({id,latitude,longitude,risk_type,created_at,reporter_name,description,image_url})=>({id,latitude,longitude,risk_type,created_at,hasImage:!!image_url,test:isTestReport(reporter_name,description)}))})
  }
  const id=params.get('photo')
  if(id){
   const q=client.from('fire_patrols').select('photo').eq('id',id)
   if(device)q.eq('created_by',user.id)
   const {data}=await q.single()
   return data?json(data):bad('ไม่พบภาพ')
  }
  const offset=Math.max(0,Number(params.get('offset'))||0)
  const query=client.from('fire_patrols').select('id,mission_id,field_data,auto_send,leader,area,team_size,lat,lng,occurred_at,result,obstacles,fire_sent,village_sent',{count:'exact'}).order('occurred_at',{ascending:false}).order('id').range(offset,offset+9)
  const record=params.get('record')
  if(record){
   if(!/^[0-9a-f-]{36}$/i.test(record))return bad('เลขภารกิจไม่ถูกต้อง')
   query.eq('id',record)
  }
  if(params.get('mode')==='samples'){
   if(device||!['approver','admin'].includes(role))return bad('ไม่มีสิทธิ์')
   query.in('id',samples)
  }else query.not('id','in',excluded)
  if(device)query.eq('created_by',user.id)
  const {data,error,count}=await query
  if(error)throw error
  if(params.has('offset')){
   const start=Math.floor((Date.now()+25200000)/86400000)*86400000-25200000
   const today=await client.from('fire_patrols').select('id',{count:'exact',head:true}).eq('created_by',user.id).not('id','in','('+samples.join(',')+',22abc5e4-8b3e-497d-ae86-79a16668d6da)').gte('occurred_at',new Date(start).toISOString()).lt('occurred_at',new Date(start+86400000).toISOString())
   return json({data,count,role,today:today.count})
  }
  return json({data,count,role})
 }catch(e){return staffErrorResponse(e)}
}
export async function POST(req:Request){
 try{
  const {client,user,device,role}=await patrolAccess(req,{minimumRole:'operator'})
  if(new URL(req.url).searchParams.has('roster')){
   if(device||role!=='admin')return bad('เฉพาะผู้ดูแล')
   const {moo,names,remove}=await req.json()
   if(!Number.isInteger(moo)||moo<1||moo>13)return bad('ตรวจหมู่บ้าน')
   if(remove){
    const {error}=await client.from('patrol_roster').update({active:false}).eq('id',remove).eq('moo',moo)
    if(error)throw error
   }else{
    if(!Array.isArray(names)||!names.length||names.length>300||names.some(n=>typeof n!=='string'||n.trim().length<2||n.length>100||/[\r\n\t]/.test(n)))return bad('วางชื่อ 1 คอลัมน์ ไม่เกิน 300 แถว')
    const {error}=await client.from('patrol_roster').upsert([...new Set<string>(names.map(n=>n.trim()))].map(label=>({moo,label,active:true})),{onConflict:'moo,label'})
    if(error)throw error
   }
   return json({ok:true})
  }
  const f=await req.formData()
  const get=(key:string)=>String(f.get(key)??'').trim()
  const leader=get('leader'), area=get('area'), result=get('result'), obstacles=get('obstacles')
  const damage_rai=get('damage_rai')&&/ไฟป่า|เพลิง/.test(result)?Number(get('damage_rai')):null
  if(damage_rai!==null&&!(damage_rai>=0&&damage_rai<=999999))return bad('ตรวจจำนวนไร่')
  const lat=Number(get('lat')),lng=Number(get('lng')),team_size=Number(get('team_size'))
  const date=new Date(get('time')+':00+07:00')
  if(!leader||!area||!result||leader.length>300||area.length>200||result.length>1200||obstacles.length>600||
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
  let field_data
  try {field_data=readFields(get)}catch(e){return bad('โปรดตรวจ '+(e as Error).message)}
  if(!['ลาดตระเวน','ประชาชนแจ้งเหตุ','ดาวเทียม',drone,'คำสั่ง/ประสานหน่วยงาน'].includes(field_data.source??''))return bad('กรุณาเลือกที่มาของภารกิจ')
  let operation=''
  if(get('operation')||field_data.source===drone||field_data.source==='คำสั่ง/ประสานหน่วยงาน'){
   try{operation=JSON.stringify(parseOp(get('operation'),field_data.source||''))}catch{return bad('ตรวจข้อมูลวิธีปฏิบัติงานและรหัสเหตุ')}
  }
  const id=get('submission')
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return bad('กรุณาโหลดหน้าใหม่')
  if(get('account')&&get('account')!==user.id)return bad('บัญชีไม่ตรงกับผู้บันทึก')
  if(samples.includes(id.toLowerCase()))return bad('ข้อมูลฝึกอบรม')
  const previous=await client.from('fire_patrols').select(columns).eq('id',id).eq('created_by',user.id).maybeSingle()
  if(previous.error)throw previous.error
  if(previous.data)return json({ok:true,...await dispatch(client,user.id,previous.data)})
  if(field_data.source==='ดาวเทียม'&&!assessment(lat,lng).inside)return bad('จุดนอกเขตใช้ดูบนแผนที่สาธารณะเท่านั้น')
  const mission_id=get('mission')||null
  if(mission_id){
   const {data:m}=await client.from('fire_missions').select('lat,lng,source,status,target').eq('id',mission_id).eq('owner_id',user.id).maybeSingle()
   if(!m||['done','clear'].includes(m.status)||m.source!==field_data.source||Math.abs(m.lat-lat)>0.00001||Math.abs(m.lng-lng)>0.00001)return bad('ตรวจสอบภารกิจและตำแหน่งอีกครั้ง')
   if(m.target?.extra?.reference)field_data.reference=m.target.extra.reference
  }else if(field_data.source==='ประชาชนแจ้งเหตุ'||(field_data.source==='ดาวเทียม'&&(!assessment(lat,lng).inside||get('event'))))return bad('กรุณารับภารกิจก่อนส่ง')
  if(get('confirmed')!=='yes'){
   const {data:recent,error:err}=await client.from('fire_patrols').select('id,mission_id,area,lat,lng,occurred_at,result').not('id','in',excluded).gte('occurred_at',new Date(+date-1800000).toISOString()).lte('occurred_at',new Date(+date+1800000).toISOString()).gte('lat',lat-0.001).lte('lat',lat+0.001).order('occurred_at',{ascending:false})
   if(err)throw err
   const match=recent.find(p=>(!mission_id||p.mission_id!==mission_id)&&nearby(lat,lng,p.lat,p.lng)<=100)
   if(match)return json({duplicate:{area:match.area,when:match.occurred_at,distance:nearby(lat,lng,match.lat,match.lng),result:device?'ตรวจสอบกับทีมก่อนส่ง':match.result.slice(0,100)}})
  }
  let shift
  if(get('rosterIds')){
   const ids=get('rosterIds').split(',')
   const moo=Number(get('teamMoo'))
   const start=get('shiftStart')+':00+07:00',end=get('shiftEnd')+':00+07:00'
   if(ids.length!==team_size||new Set(ids).size!==ids.length||!Number.isInteger(moo)||moo<1||moo>13||!(Date.parse(start)<Date.parse(end)&&Date.parse(end)<=Date.now()+60000))return bad('ตรวจรายชื่อและเวลาเริ่ม–สิ้นสุด')
   if(device&&(await client.from('patrol_devices').select('moo').eq('id',user.id).single()).data?.moo!==moo)return bad('หมู่ไม่ตรงกับเครื่อง')
   shift={moo,ids,start,end}
  }
  const parts=f.getAll("evidence")
  if(parts.length>5)return bad("แนบได้ไม่เกิน 5 ภาพ")
  const images:string[]=[]
  for(const part of parts){
   if(!(part instanceof File)||part.size>700000)return bad("ภาพแยกใหญ่เกินไป")
   try{const image=sharp(Buffer.from(await part.arrayBuffer()),{limitInputPixels:36000000})
    if((await image.metadata()).format!=="jpeg")return bad("ภาพแยกต้องเป็น JPEG")
    images.push((await image.rotate().resize(1440,1440,{fit:"inside",withoutEnlargement:true}).jpeg({quality:85}).toBuffer()).toString("base64"))
   }catch{return bad("อ่านภาพแยกไม่ได้")}
  }
  const {error}=await client.from('fire_patrols').insert({id,damage_rai,mission_id,outcome:outcome(result),share_photo:get('share_photo')==='yes',field_data:{...field_data,...(operation?{_operation:operation}:{}),_backup_images:images,...(shift?{_shift:shift}:{})},auto_send:true,leader,area,result,obstacles,team_size,lat,lng,occurred_at:date.toISOString(),photo,created_by:user.id})
  if(error&&error.code!=='23505')throw error
  const {data:p}=await client.from('fire_patrols').select(columns).eq('id',id).eq('created_by',user.id).eq('auto_send',true).single()
  if(!p)return json({ok:true,fire:'ตรวจสอบประวัติ',village:'ตรวจสอบประวัติ'})
  return json({ok:true,...await dispatch(client,user.id,p)})
 }catch(e){return staffErrorResponse(e)}
}

type Client=Awaited<ReturnType<typeof authenticateStaff>>['client']
type RecordRow=Patrol & {share_photo:boolean;fire_key:string;village_key:string}
const columns='id,share_photo,field_data,auto_send,leader,area,team_size,lat,lng,occurred_at,result,obstacles,fire_sent,village_sent,fire_key,village_key'
async function dispatch(client:Client,actor:string,p:RecordRow){
 if(samples.includes(p.id.toLowerCase()))throw Error("ข้อมูลฝึกอบรม")
 const result={fire:p.fire_sent?'รับแล้ว':'ยังไม่ยืนยัน',village:p.village_sent?'รับแล้ว':'ยังไม่ยืนยัน'}
 if(p.field_data?.source==='ดาวเทียม'&&!assessment(p.lat,p.lng).inside)return {fire:'นอกเขต · งดส่ง',village:'นอกเขต · งดส่ง'}
 if(p.fire_sent&&p.village_sent)return result
 try{
  const token=process.env.LINE_CHANNEL_ACCESS_TOKEN
  if(!token)return result
  const {data:rows}=await client.from('line_group_destinations').select('line_target_id').eq('target_type','group').eq('active',true)
  const headers={Authorization:'Bearer '+token}
  const groups=await Promise.all((rows??[]).map(async row=>{
   const target=row.line_target_id
   const r=await fetch('https://api.line.me/v2/bot/group/'+encodeURIComponent(target)+'/summary',{headers,cache:'no-store',signal:AbortSignal.timeout(4500)}).catch(()=>null)
   return {target,name:r?.ok?(await r.json()).groupName||'':''}
  }))
  await Promise.allSettled((['fire','village'] as const).map(async channel=>{
   if(p[channel==='fire'?'fire_sent':'village_sent'])return
   const ids=[...new Set(groups.filter(g=>matchesGroup(g.name,channel)).map(g=>g.target))]
   if(ids.length!==1){result[channel]='ตรวจสอบชื่อกลุ่มและบอต';return}
   const key=channel==='fire'?p.fire_key:p.village_key
   for(let i=0;i<2;i++){
    const r=await fetch('https://api.line.me/v2/bot/message/push',{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Line-Retry-Key':key},body:JSON.stringify({to:ids[0],messages:[patrolCard(p,channel),...(p.share_photo?[imageMessage(p.id,token)]:[])]}),signal:AbortSignal.timeout(5000)}).catch(()=>null)
    if(r?.ok||(r?.status===409&&r.headers.has('x-line-accepted-request-id'))){
     const sent=channel+'_sent'
     result[channel]='รับแล้ว แต่ยังไม่ยืนยันสถานะในประวัติ'
     const {error}=await client.from('fire_patrols').update({[sent]:new Date().toISOString(),[channel+'_by']:actor}).eq('id',p.id).is(sent,null)
     if(!error)result[channel]='รับแล้ว'
     return
    }
    if(r&&r.status<500){result[channel]='LINE ไม่รับข้อความ ('+r.status+')';return}
   }
  }))
 }catch{return result}
 return result
}

// Recovery only. A retry never creates a second patrol or pushes to an acknowledged group.
export async function PATCH(req:Request){
 try{
  const {client,user}=await authenticateStaff(req,{minimumRole:'approver'})
  const {id}=await req.json()
  if(typeof id!=='string'||samples.includes(id.toLowerCase()))return bad('ข้อมูลฝึกอบรม')
  const {data:p}=await client.from('fire_patrols').select(columns).eq('id',id).eq('auto_send',true).single()
  if(!p)return bad('ไม่พบรายการส่งอัตโนมัติ')
  return json(await dispatch(client,user.id,p))
 }catch(e){return staffErrorResponse(e)}
}

