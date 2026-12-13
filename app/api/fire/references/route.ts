import {staffServerClient} from '@/lib/staff/security'
import {localRecord} from '@/lib/hotspot/record'

// Publish observation fields only. No device, personnel, notes, or LINE metadata.
export async function GET(){
 const since=new Date(Date.now()-30*86400000).toISOString()
 const {data,error}=await staffServerClient().from('satellite_reports')
  .select('cells,observed_at,origin').is('village',null).gte('observed_at',since)
  .order('observed_at',{ascending:false}).limit(500)
 if(error)return Response.json({error:'โหลดข้อมูลอ้างอิงไม่ได้'},{status:503})
 const points=(data??[]).flatMap(row=>{
  const c=row.cells,latitude=Number(c?.[3]),longitude=Number(c?.[4])
  if(!(latitude>5&&latitude<21&&longitude>97&&longitude<106)||localRecord(row))return []
  const sample=/ตัวอย่าง|ทดสอบ|mock|demo/i.test(row.origin)
  return [{latitude,longitude,acquiredAt:row.observed_at,satellite:c[7],ID_Hotspot:c[0],
   tambon:c[8],district:c[9],province:c[10],forest_type:c[13],confidence:c[17],
   reference:true,sample,source:sample?'ไฟล์ตัวอย่าง · ข้อมูลอ้างอิง':'ทะเบียนดาวเทียม · ข้อมูลอ้างอิง'}]
 })
 return Response.json({points},{headers:{'Cache-Control':'public, max-age=60, s-maxage=300'}})
}
