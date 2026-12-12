import {patrolAccess} from '@/lib/staff/device'
import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {columns,deliver,storeRows,zones} from '@/lib/hotspot/server'
import {record,type Observation} from '@/lib/hotspot/record'
export async function GET(req:Request){
 try{
  const {client}=await patrolAccess(req,{minimumRole:'operator'})
  const {data,error}=await client.from('satellite_reports').select(columns).order('observed_at',{ascending:false}).limit(100)
  if(error)throw error
  const {data:monitor}=await client.from('satellite_monitor').select('checked_at,state').single()
  const id=new URL(req.url).searchParams.get('hotspot')
  if(id&&/^[a-f0-9-]{36}$/.test(id)&&!data.some(p=>p.id===id)){
   const {data:item}=await client.from('satellite_reports').select(columns).eq('id',id).maybeSingle()
   if(item)data.unshift(item)
  }
  return Response.json({data,monitor},{headers:{'Cache-Control':'private, no-store'}})
 }catch(e){return staffErrorResponse(e)}
}
export async function POST(req:Request){
 try{
  const {client,user}=await authenticateStaff(req,{minimumRole:'operator'})
  const input=await req.json()
  if(!Array.isArray(input.rows)||!input.rows.length||input.rows.length>100)return Response.json({error:'ตรวจจำนวนจุด'},{status:400})
  let rows:Observation[]
  try{rows=input.rows.map((r:unknown)=>record(r,zones))}
  catch(e){return Response.json({error:(e as Error).message},{status:400})}
  const count=rows.filter(r=>r.eligible).length
  const watch=rows.filter(r=>r.staff_watch).length
  if(count!==input.confirmed||watch!==(input.watch??0)||count+watch>10)return Response.json({error:'ตรวจจำนวนจุดที่จะส่งอีกครั้ง ส่งได้ไม่เกิน 10 จุดต่อครั้ง'},{status:400})
  const saved=await storeRows(client,rows,'เจ้าหน้าที่นำเข้า',user.id)
  const sent=await deliver(client,saved)
  return Response.json({saved:saved.length,duplicates:rows.length-saved.length,sent,pending:saved.filter(r=>r.eligible||r.staff_watch).length-sent})
 }catch(e){return staffErrorResponse(e)}
}
