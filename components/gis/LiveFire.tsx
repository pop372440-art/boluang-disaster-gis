'use client'
import {useEffect,useRef,useState} from 'react'
import Link from 'next/link'
import HotspotDetail,{InteractiveBands} from './HotspotDetail'
import HotspotStatus from './HotspotStatus'
import {assessment} from '@/lib/hotspot/boundary'
import {villageContexts,type VillageContext} from '@/lib/gis/area-context'
type Point=Record<string,unknown>&{latitude:number;longitude:number}
type Feed={points:Point[];quality:string;stamp:string;radius:number;now:number}
export default function LiveFire({live,day,reportDay}:{live:boolean;day:string;reportDay:string}){
 const [feed,setFeed]=useState<Feed|null>(null),[failed,fail]=useState(false),[retry,refresh]=useState(0)
 const [filter,select]=useState<number|null>(-1),[point,setPoint]=useState<Point|null>(null)
 const [villages,setVillages]=useState<VillageContext[]>([])
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  if(!live)return
  let active=true
  fetch('/geojson/block.json').then(r=>r.json()).then(data=>{if(active)setVillages(villageContexts(data))}).catch(()=>{})
  return ()=>{active=false}
 },[live])
 useEffect(()=>{
  let active=true,busy=false
  async function read(){
   if(busy)return
   busy=true
   try{
    const res=await fetch('/api/environment/summary?latitude=18.1633&longitude=98.3744',{cache:'no-store',signal:AbortSignal.timeout(30000)})
    if(!res.ok)throw Error()
    const data=await res.json(),f=data.fire,quality=String(f?.quality?.state).toUpperCase()
    if(f?.state!=='ready'||!Array.isArray(f.hotspots)||!['FRESH','STALE'].includes(quality))throw Error()
    const points:Point[]=f.hotspots.filter((p:Point)=>p&&!p.reference&&!p.sample).map((p:Point)=>({...p,latitude:Number(p.latitude),longitude:Number(p.longitude),source:f.source})).filter((p:Point)=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&p.latitude!==0&&p.longitude!==0)
    if(f.hotspots.length&&!points.length)throw Error()
    if(active){setFeed({points,quality,stamp:data.fetchedAt||'',radius:Number(f.radiusKm)||50,now:Date.now()});fail(false)}
   }catch{if(active){fail(true);setFeed(null)}}finally{busy=false}
  }
  void read()
  const timer=setInterval(read,600000)
  return ()=>{active=false;clearInterval(timer)}
 },[retry])
 const url='/daily-report'+(day?'?day='+encodeURIComponent(day):'')
 const today=feed?new Date(feed.now+25200000).toISOString().slice(0,10):''
 const cutoff=Date.parse(reportDay+'T07:00:00+07:00')
 const recent=feed?.points.filter(p=>assessment(p.latitude,p.longitude).inside&&Date.parse(String(p.acquiredAt))>=cutoff&&Date.parse(String(p.acquiredAt))<=feed.now)||[]
 const tab='flex min-h-12 items-center justify-center rounded-lg px-2 text-center font-semibold '
 return <div className="mx-auto max-w-5xl space-y-3 px-4 pt-4">
 <nav className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 text-sm">
 <Link className={tab+(!live?'bg-teal-900 text-white':'')} href={url}>รายงานประจำวัน</Link>
 <Link className={tab+(live?'bg-teal-900 text-white':'')} href={url+(day?'&':'?')+'view=live'}>สถานการณ์ล่าสุด</Link></nav>
 {feed?.quality==='FRESH'&&reportDay===today&&recent.length>0&&<Link href={url+(day?'&':'?')+'view=live'} onClick={()=>select(0)} className="block rounded-lg border border-orange-300 bg-orange-50 p-3 font-semibold text-orange-950">พบจุดความร้อนในเขตหลังตัดยอด 07.00 น. จำนวน {recent.length} จุด · ดูสถานการณ์ล่าสุด →</Link>}
 {failed&&<p role="alert">โหลดสถานการณ์ล่าสุดไม่ได้ <button className="underline" onClick={()=>{fail(false);refresh(x=>x+1)}}>ลองอีกครั้ง</button></p>}
 {live&&<section className="mx-auto max-w-2xl space-y-3 rounded-xl bg-white p-4">
 <h1 className="text-xl font-bold">สถานการณ์จุดความร้อนล่าสุด</h1>
 <p className="text-sm">ข้อมูลดาวเทียมทั้งในและนอกเขต ณ เวลาที่ระบุ · รอตรวจสอบภาคสนาม</p>
 {!feed&&!failed&&<p>กำลังตรวจข้อมูล…</p>}
 {feed&&<><HotspotStatus quality={feed.quality} count={feed.points.length} fetchedAt={feed.stamp} radius={feed.radius} onOpen={()=>select(-1)}/>
 <InteractiveBands points={feed.points} villages={villages} filter={filter} select={select} open={p=>{setPoint(p);dialog.current?.showModal()}}/></>}
 <dialog className="fixed inset-0 m-auto rounded-xl backdrop:bg-black/50" ref={dialog} aria-label="รายละเอียดจุดความร้อน" onClose={()=>setPoint(null)}>
 <button aria-label="ปิดรายละเอียด" className="absolute right-0 top-0 z-10 h-10 w-10 text-xl text-white" onClick={()=>dialog.current?.close()}>×</button>
 {point&&<HotspotDetail point={point} villages={villages}/>}</dialog>
 </section>}
 </div>
}
