import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {finding,initial,parseOp} from '@/lib/staff/operation'
import type {Row} from '@/lib/staff/patrol-stats'
const excluded='(41bb9f9a-98c1-4c16-8900-6a7e134f9a3a,ad0b9fc4-0c94-4dd2-8e90-69052fc1ce7b,22abc5e4-8b3e-497d-ae86-79a16668d6da)'
export async function GET(req:Request){
 try{
 const {client,role,actor}=await authenticateStaff(req)
 if(!['admin','executive'].includes(role)&&!(role==='approver'&&actor.coordinator&&actor.unit))return new Response(null,{status:403})
 const q=new URL(req.url).searchParams
 const dates=['from','to'].map(k=>q.get(k)||'')
 const [a,b]=dates.map(d=>Date.parse(d+'T00:00:00+07:00'))
 if(!dates.every(d=>/^\d{4}-\d\d-\d\d$/.test(d))||!(b>=a&&b-a<=365*86400000))return new Response(null,{status:400})
 const rows:Row[]=[]
 const keys=new Map<string,Set<string>>()
 for(let i=0;;){
 const {data,error}=await client.from('fire_patrols').select('id,occurred_at,lat,lng,result,damage_rai,src:field_data->>source,op:field_data->>_operation,fire_missions(event_key)').not('id','in',excluded).gte('occurred_at',new Date(a).toISOString()).lt('occurred_at',new Date(b+86400000).toISOString()).order('occurred_at').order('id').range(i,i+199)
 if(error||!data)throw Error()
 for(const p of data){
 if(/ทดสอบ|ฝึกซ้อม|จำลอง|\b(test|mock|demo)\b/i.test(p.result))continue
 const source=['ลาดตระเวน','โดรนลาดตระเวน','คำสั่ง/ประสานหน่วยงาน','ดาวเทียม','ประชาชนแจ้งเหตุ'].includes(p.src)?p.src:'ไม่ระบุ'
 const {ways,ground,minutes,start,code}=p.op?parseOp(p.op,source):initial()
 const m=Array.isArray(p.fire_missions)?p.fire_missions[0]:p.fire_missions
 const key=m?.event_key||''
 if(key&&code)keys.set(key,(keys.get(key)||new Set<string>()).add(code))
 rows.push({time:new Date(Date.parse(p.occurred_at)+25200000).toISOString().slice(0,19),lat:Number(p.lat),lng:Number(p.lng),source,ways,ground,minutes:Number(minutes),start,event:key||code,result:finding(p.result),damage:p.damage_rai==null?null:Number(p.damage_rai)})
 }
 i+=data.length
 if(data.length<200)break
 }
 const ids=new Map<string,string>()
 for(const r of rows){
 const links=keys.get(r.event)
 if(links&&links.size>1)return new Response(null,{status:409})
 const key=links?[...links][0]:r.event
 if(key&&!ids.has(key))ids.set(key,String(ids.size+1))
 r.event=ids.get(key)||''
 }
 return Response.json(rows,{headers:{'Cache-Control':'private, no-store'}})
 }catch(e){return staffErrorResponse(e)}
}
