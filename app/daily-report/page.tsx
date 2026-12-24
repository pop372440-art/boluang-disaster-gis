import LiveFire from '@/components/gis/LiveFire'
import {cache} from 'react'
import Link from 'next/link'
import {staffServerClient} from '@/lib/staff/security'
import {bulletin} from '@/lib/hotspot/bulletin'
import {base} from '@/lib/hotspot/notify'
import {cutoff,periodData} from '@/lib/hotspot/day-report'
import Share from './Share'

export const dynamic='force-dynamic'
type Props={searchParams:Promise<{day?:string;view?:string;round?:string;at?:string}>}
const report=cache(async (day?:string,round?:string,at?:string)=>{
 if(day&&!cutoff(day))return null
 const query=staffServerClient().from('daily_fire_briefs').select('report_day,card').not('card','is',null)
 if(day)query.eq('report_day',day)
 const {data,error}=await query.order('report_day',{ascending:false}).limit(1).maybeSingle()
 if(error)throw Error('report unavailable')
 if(!data||!cutoff(data.report_day))return null
 const date=data.report_day
 const info=bulletin(date,data.card)
 if(round==='pm'||round==='24h'){
  const period=await periodData(cutoff(date)!,round,at)
  if(!period)return null
  const {count,areas,status}=period.details
  const suffix='&round='+round+'&at='+period.received
  const description=[period.range,'จุดความร้อนในเขต '+count,...areas.slice(0,3),status,'อากาศและ PM2.5 อ้างอิงรอบเช้า'].join(' · ')
  return {date,title:period.label+' • '+info.title,description,url:base+'/daily-report?day='+date+suffix,image:base+'/api/fire/infographic?day='+date+'&daily=1&v=7'+suffix}
 }
 const title='สรุปเช้าบ่อหลวง • '+info.title
 const description='จุดความร้อนในเขต '+info.count+' · '+info.status+' · PM2.5 เฉลี่ย 24 ชม. '+(info.mean?info.mean+' µg/m³ (แบบจำลอง)':'ข้อมูลไม่ครบ')
 return {date,title,description,url:base+'/daily-report?day='+date,image:base+'/api/fire/infographic?day='+date+'&daily=1&v=6'}
})
export async function generateMetadata({searchParams}:Props){
 const {day,round,at}=await searchParams
 const r=await report(day,round,at).catch(()=>null)
 if(!r)return {title:'รายงานประจำวันบ่อหลวง',openGraph:null}
 const {title,description,url,image}=r
 return {title,description,openGraph:{title,description,url,images:[{url:image,alt:title,type:'image/jpeg'}]}}
}
export default async function Page({searchParams}:Props){
 const {day,view,round,at}=await searchParams
 let failed=false
 const r=await report(day,round,at).catch(()=>{failed=true;return null})
 const today=new Date(Date.now()+25200000).toISOString().slice(0,10)
 return <main className="min-h-screen bg-[#eff4f1] pb-24 text-[#103c32]">
 <header className="bg-[#083e32] text-white"><div className="mx-auto flex max-w-5xl items-center justify-between gap-3 p-4"><Link href="/">← แผนที่ GIS</Link><strong>เทศบาลตำบลบ่อหลวง</strong></div></header>
 <nav aria-label="รอบรายงานและสถานการณ์ล่าสุด" className="mx-auto max-w-5xl px-2 pt-4 sm:px-4">
 <div className="grid grid-cols-4 gap-1 rounded-xl border border-teal-900/15 bg-white p-1 text-xs font-semibold sm:text-base">
 {([['am','เช้า','07.00 น.'],['pm','บ่าย','15.00 น.'],['24h','สรุป','24 ชม.'],['live','สถานการณ์','ล่าสุด']] as const).map(([id,label,time])=>{
 const current=view==='live'?'live':round==='pm'||round==='24h'?round:'am'
 const href='/daily-report?day='+encodeURIComponent(r?.date||day||today)+(id==='live'?'&view=live':'&round='+id)
 return <a key={id} href={href} aria-current={id===current?'page':undefined}
 className={'flex min-h-12 flex-col items-center justify-center rounded-lg py-1 text-center leading-5 focus-visible:outline-2 focus-visible:outline-teal-700 sm:flex-row '+(id===current?'bg-teal-900 text-white':'hover:bg-teal-50')}>
 <span>{label}</span><span className={id==='live'?'':'sm:ml-1'}>{time}</span></a>
 })}
 </div></nav>
 {view==='live'&&<LiveFire/>}
 {view!=='live'&&<div className="mx-auto grid max-w-5xl items-start gap-5 p-4 md:grid-cols-[330px_1fr] md:py-8">
 <section className="space-y-4 md:sticky md:top-5">
 <h1 className="text-2xl font-bold">รายงานสาธารณะประจำวัน</h1>
 <form className="flex flex-wrap items-center gap-2" action="/daily-report"><input type="hidden" name="round" value={round||'am'}/><input className="min-w-0 rounded-lg border border-slate-300 bg-white p-2" aria-label="วันที่รายงาน" type="date" required name="day" max={today} defaultValue={r?.date||day||today}/><button className="rounded-lg bg-teal-900 px-4 py-2 text-white">ดูรายงาน</button></form>
 {r?<><h2 className="text-lg font-bold">{r.title}</h2>
 {r.date!==today&&<p className="bg-amber-100 p-2">รายงานย้อนหลัง · ไม่ใช่ข้อมูลวันนี้</p>}
 <p>{r.description}</p></>:<p role="alert">{failed?'โหลดรายงานไม่ได้ โปรดลองใหม่':'ยังไม่มีรายงานรอบ 07.00 น. สำหรับวันที่เลือก'}</p>}
 <div className="flex gap-4 text-sm font-semibold underline"><Link href="/center/executive">ศูนย์สถานการณ์ผู้บริหาร</Link><Link href="/dashboard">สถิติการแจ้งเหตุ</Link></div>
 </section>
 {r&&<Share key={r.image} fileRound={round==='pm'?'pm':round==='24h'?'24h':'am'} {...r}/>}
 </div>}</main>
}
