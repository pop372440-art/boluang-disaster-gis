import LiveFire from '@/components/gis/LiveFire'
import {cache} from 'react'
import Link from 'next/link'
import {staffServerClient} from '@/lib/staff/security'
import {bulletin} from '@/lib/hotspot/bulletin'
import {base} from '@/lib/hotspot/notify'
import {cutoff} from '@/lib/hotspot/day-report'
import Share from './Share'

export const dynamic='force-dynamic'
type Props={searchParams:Promise<{day?:string;view?:string}>}
const report=cache(async (day?:string)=>{
 if(day&&!cutoff(day))return null
 const query=staffServerClient().from('daily_fire_briefs').select('report_day,card').not('card','is',null)
 if(day)query.eq('report_day',day)
 const {data,error}=await query.order('report_day',{ascending:false}).limit(1).maybeSingle()
 if(error)throw Error('report unavailable')
 if(!data||!cutoff(data.report_day))return null
 const date=data.report_day
 const info=bulletin(date,data.card)
 const title='สรุปเช้าบ่อหลวง • '+info.title
 const description='จุดความร้อนในเขต '+info.count+' · '+info.status+' · PM2.5 เฉลี่ย 24 ชม. '+(info.mean?info.mean+' µg/m³ (แบบจำลอง)':'ข้อมูลไม่ครบ')
 return {date,title,description,url:base+'/daily-report?day='+date,image:base+'/api/fire/infographic?day='+date+'&daily=1&v=6'}
})
export async function generateMetadata({searchParams}:Props){
 const r=await report((await searchParams).day).catch(()=>null)
 if(!r)return {title:'รายงานประจำวันบ่อหลวง',openGraph:null}
 const {title,description,url,image}=r
 return {title,description,openGraph:{title,description,url,images:[{url:image,alt:title,type:'image/jpeg'}]}}
}
export default async function Page({searchParams}:Props){
 const {day,view}=await searchParams
 let failed=false
 const r=await report(day).catch(()=>{failed=true;return null})
 const today=new Date(Date.now()+25200000).toISOString().slice(0,10)
 return <main className="min-h-screen bg-[#eff4f1] pb-24 text-[#103c32]">
 <header className="bg-[#083e32] text-white"><div className="mx-auto flex max-w-5xl items-center justify-between gap-3 p-4"><Link href="/">← แผนที่ GIS</Link><strong>เทศบาลตำบลบ่อหลวง</strong></div></header>
 <LiveFire live={view==='live'} day={day||''} reportDay={r?.date||''}/>
 {view!=='live'&&<div className="mx-auto grid max-w-5xl items-start gap-5 p-4 md:grid-cols-[330px_1fr] md:py-8">
 <section className="space-y-4 md:sticky md:top-5">
 <h1 className="text-2xl font-bold">รายงานสาธารณะประจำวัน</h1>
 <form className="flex flex-wrap items-center gap-2" action="/daily-report"><input className="min-w-0 rounded-lg border border-slate-300 bg-white p-2" aria-label="วันที่รายงาน" type="date" required name="day" max={today} defaultValue={r?.date||day||today}/><button className="rounded-lg bg-teal-900 px-4 py-2 text-white">ดูรายงาน</button><Link href="/daily-report" className="underline">รอบเช้าล่าสุด</Link></form>
 {r?<><h2 className="text-lg font-bold">{r.title}</h2>
 {r.date!==today&&<p className="bg-amber-100 p-2">รายงานย้อนหลัง · ไม่ใช่ข้อมูลวันนี้</p>}
 <p>{r.description}</p></>:<p role="alert">{failed?'โหลดรายงานไม่ได้ โปรดลองใหม่':'ยังไม่มีรายงานรอบ 07.00 น. สำหรับวันที่เลือก'}</p>}
 <div className="flex gap-4 text-sm font-semibold underline"><Link href="/center/executive">ศูนย์สถานการณ์ผู้บริหาร</Link><Link href="/dashboard">สถิติการแจ้งเหตุ</Link></div>
 </section>
 {r&&<Share key={r.date} {...r}/>}
 </div>}</main>
}
