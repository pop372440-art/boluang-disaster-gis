'use client'
import {useEffect,useState} from 'react'

type Check={checkedAt:string;state:string;serverTime:number}
const thai=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function stamp(time:number){return Number.isFinite(time)?thai.format(time)+' น.':'ไม่ทราบเวลา'}

export default function HotspotStatus({quality,count,fetchedAt,radius,onOpen}:{onOpen?:()=>void;quality:string;count?:number;fetchedAt:string;radius:number}){
 const [monitor,setMonitor]=useState<Check|null>()
 useEffect(()=>{
  let active=true
  let controller:AbortController|undefined
  async function refresh(){
   controller?.abort()
   const current=new AbortController()
   controller=current
   const timeout=setTimeout(()=>current.abort(),9000)
   try{
    const res=await fetch('/api/fire/status',{cache:'no-store',signal:current.signal})
    if(!res.ok)throw Error()
    const check=await res.json()
    if(active&&controller===current)setMonitor(check)
   }catch{if(active&&controller===current)setMonitor(null)}
   finally{clearTimeout(timeout)}
  }
  const resume=()=>{if(!document.hidden)void refresh()}
  const offline=()=>{controller?.abort();setMonitor(null)}
  void refresh()
  const timer=setInterval(resume,60000)
  document.addEventListener('visibilitychange',resume)
  window.addEventListener('online',resume)
  window.addEventListener('offline',offline)
  return ()=>{active=false;controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);window.removeEventListener('offline',offline)}
 },[])
 const checked=Date.parse(monitor?.checkedAt||'')
 const now=monitor?.serverTime??Date.now()
 const fetched=Date.parse(fetchedAt)
 const old=quality==='STALE'||!Number.isFinite(fetched)||now-fetched>20*60000||fetched-now>60000
 const loading=!quality||monitor===undefined
 const title=loading?'กำลังตรวจสอบสถานะ…':
  count===undefined?'โหลดข้อมูลจุดความร้อนไม่ได้':
  !monitor||!Number.isFinite(checked)||checked>now?'ยังยืนยันการตรวจอัตโนมัติไม่ได้':
  now-checked>15*60000?'การตรวจอัตโนมัติล่าช้า':
  monitor.state==='partial'?'ตรวจสอบได้เพียงบางส่วน':
  monitor.state==='pending'?'มีรายการรอส่งแจ้งเตือน':
  monitor.state!=='ready'?'การตรวจอัตโนมัติขัดข้อง':
  old||quality!=='FRESH'?'ข้อมูลแผนที่ยังไม่เป็นปัจจุบัน':null
 const normal=title===null
 const result=!quality?'กำลังโหลดข้อมูลดาวเทียม…':count===undefined?'ยังสรุปจำนวนจุดไม่ได้':
  old?'ข้อมูลเดิม '+count+' จุด · รอข้อมูลใหม่':
  count===0?'ไม่พบจุดความร้อนในชุดข้อมูลล่าสุด':'พบจุดความร้อน '+count+' จุดในชุดข้อมูลล่าสุด'
 return <section onClick={onOpen} style={onOpen?{cursor:'pointer'}:undefined} role="status" aria-label="สถานะการเฝ้าระวัง" className={'mb-2 rounded-lg border p-3 text-sm leading-6 '+(normal?'border-teal-200 bg-teal-50 text-teal-950':loading?'border-slate-200 bg-white text-slate-700':'border-amber-300 bg-amber-50 text-amber-950')}>
  <h3 className="flex items-center gap-2 font-bold"><span aria-hidden className={'size-2.5 shrink-0 rounded-full '+(normal?'bg-emerald-600':loading?'bg-slate-400':'bg-amber-600')}/>{title??'ระบบเฝ้าระวังจุดความร้อนทำงานปกติ'}</h3>
  {onOpen?<button type="button" className="min-h-11 text-left font-semibold underline underline-offset-4">{result} · ดูรายการ</button>:<p>{result}</p>}
  <p>ตรวจอัตโนมัติล่าสุด {stamp(checked)}</p>
  {Number.isFinite(fetched)&&<p>ข้อมูลแผนที่ ณ {stamp(fetched)}</p>}
  <p>รัศมี {radius} กม. · ตรวจทุก 10 นาที</p>
 </section>
}
