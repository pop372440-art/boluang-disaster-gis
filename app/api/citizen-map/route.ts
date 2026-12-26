import {staffServerClient} from '@/lib/staff/security'
import {isTrial,departments} from '@/lib/gis-dispatch'
import {isTestReport} from '@/lib/gis/patrol-location'
import {createHash} from 'node:crypto'
export const dynamic='force-dynamic'
export async function GET(){
 const headers={'Cache-Control':'private, no-store'}
 try{
 const db=staffServerClient(),points=[]
 for(let offset=0;;offset+=300){
 const {data,error}=await db.from('boluang_disaster_reports').select('id,workflow_state,risk_type,village_name,severity_level,latitude,longitude,created_at,reporter_name,description').in('workflow_state',['received','in_progress','pending_approval']).order('id').range(offset,offset+299)
 if(error||!data)throw Error()
 const units=new Map<string,string>()
 for(let n=0;n<data.length;n+=50){
 const ids=data.slice(n,n+50).map(r=>r.id)
 const orders=await db.from('gis_dispatch_orders').select('report_id,department,revision').in('report_id',ids).order('revision',{ascending:false})
 for(const o of orders.data||[])if(!units.has(o.report_id))units.set(o.report_id,departments.includes(o.department)?o.department:'')
 }
 for(const r of data){
 if(isTrial(r.reporter_name||'')||isTestReport(r.reporter_name,r.description)||/ทดสอบ|จำลอง|mock/i.test([r.reporter_name,r.description].join(' ')))continue
 const lat=Number(r.latitude),lng=Number(r.longitude)
 if(!(lat>=17.9&&lat<=18.4&&lng>=98&&lng<=98.8))continue
 points.push({department:units.get(r.id)||null,id:createHash('sha256').update('map-'+r.id).digest('hex').slice(0,20),latitude:+lat.toFixed(3),longitude:+lng.toFixed(3),risk_type:r.risk_type,village_name:r.village_name,severity_level:r.severity_level,created_at:r.created_at,status:r.workflow_state==='pending_approval'?'รออนุมัติปิดงาน':r.workflow_state==='in_progress'?'กำลังดำเนินการ':'รับเรื่องแล้ว'})
 }
 if(data.length<300)break
 }
 return Response.json(points,{headers})
 }catch{return Response.json({error:'unavailable'},{status:503,headers})}
}