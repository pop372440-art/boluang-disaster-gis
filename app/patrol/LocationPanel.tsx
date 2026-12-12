'use client'
import {geolocationFailureCopy,shouldRetryGeolocation} from '@/lib/weather/geolocation'
import dynamic from 'next/dynamic'
import {useEffect,useState,useRef} from 'react'
import {villageContexts} from '@/lib/gis/area-context'
import {locate,targetOf,villageName,type Target} from '@/lib/gis/patrol-location'
import blocks from '../../public/geojson/block.json'

const MapView=dynamic(()=>import('./PatrolMap'),{ssr:false,loading:()=><p>กำลังเปิดแผนที่…</p>})
export const villages=villageContexts(blocks)
type Row=Record<string,unknown>
type Props={selected:Target|null;pick:(t:Target)=>void;reports:()=>Promise<Row[]>;busy:boolean}
export default function LocationPanel({selected,pick,reports,busy}:Props){
 const [calls,setCalls]=useState<Target[]>([]),[hot,setHot]=useState<Target[]>([])
 const [reportStatus,setReportStatus]=useState('กำลังโหลด'),[satStatus,setSatStatus]=useState('กำลังโหลด')
 const [loading,setLoading]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0)
 const seq=useRef(0)
 useEffect(()=>{seq.current++;setLoading(false)},[selected])
 const village=selected&&locate(selected,villages)
 useEffect(()=>{
  let done=false
  setReportStatus('กำลังโหลด');setSatStatus('กำลังโหลด');setHot([]);setCalls([])
  const points=(rows:Row[],sat:boolean)=>rows.map(r=>targetOf(r,sat)).filter((p):p is Target=>!!p&&!!locate(p,villages))
  void reports().then(rows=>{if(!done){const items=points(rows,false);setCalls(items);setReportStatus(items.length+' จุด')}}).catch(()=>{if(!done)setReportStatus('โหลดไม่ได้')})
  void fetch('/api/environment/summary',{cache:'no-store'}).then(r=>r.json()).then(({fire})=>{
   if(done)return
   if(fire?.state!=='ready'||!Array.isArray(fire.hotspots))throw Error()
   const items=points(fire.hotspots,true)
   setHot(items);setSatStatus(items.length+' จุด')
  }).catch(()=>{if(!done)setSatStatus('ข้อมูลไม่พร้อม')})
  return ()=>{done=true;seq.current++}
 },[refresh,reports])
 function choose(p:Target){
  if(busy)return
  seq.current++;setLoading(false);setError('')
  pick(p)
 }
 function gps(){
  const id=++seq.current
  if(!navigator.geolocation){setError('อุปกรณ์ไม่รองรับ GPS กรุณาแตะแผนที่');return}
  setLoading(true);setError('')
  function request(retry:boolean){
   navigator.geolocation.getCurrentPosition(({coords})=>{
    if(seq.current===id)choose({lat:coords.latitude,lng:coords.longitude,source:'ลาดตระเวน',label:'GPS ±'+Math.ceil(coords.accuracy)+' ม.'})
   },err=>{
    if(seq.current!==id)return
    if(!retry&&shouldRetryGeolocation(err)){request(true);return}
    setLoading(false);setError(geolocationFailureCopy(err,window.isSecureContext).text)
   },{enableHighAccuracy:!retry,timeout:retry?6000:10000,maximumAge:0})
  }
  request(false)
 }
 const label=(t:Target)=>[t.label,locate(t,villages)?.name,t.lat.toFixed(5),t.lng.toFixed(5)].join(' · ')
 return <section id="position-panel" tabIndex={-1} className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:sticky lg:top-3 lg:p-4">
 <div className="flex items-center justify-between"><h2 className="font-bold text-lg">เลือกจุดปฏิบัติงาน</h2><button type="button" className="min-h-10 px-2 font-semibold text-teal-800" onClick={()=>setRefresh(v=>v+1)}>โหลดเหตุใหม่</button></div>
 <button disabled={busy||loading} type="button" onClick={gps} className="min-h-12 w-full rounded-xl bg-teal-700 font-bold text-white disabled:opacity-70">{loading?'กำลังหาตำแหน่ง…':'ใช้พิกัด GPS ปัจจุบัน'}</button>
 {error&&<p role="alert" className="text-rose-800">{error}</p>}
 <div className="grid grid-cols-2 gap-2">
 {[calls,hot].map((items,i)=><label key={i} className={'min-w-0 rounded-xl p-2 text-sm font-semibold '+(i?'bg-orange-50 text-orange-900':'bg-blue-50 text-blue-900')}>
 {i?'● ดาวเทียม':'● ประชาชนแจ้งเหตุ'}
 <select value="" disabled={!items.length||busy} className="mt-1 block min-h-10 w-full rounded-lg bg-white p-1 text-slate-900" onChange={e=>choose(items[Number(e.target.value)])}>
 <option value="" disabled>{items.length?'เลือกจาก ':''}{i?satStatus:reportStatus}</option>
 {items.map((t,j)=><option key={j} value={j}>{label(t)}</option>)}</select></label>)}
 </div>
 <p className="text-sm text-slate-600">แตะแผนที่เพื่อปักหมุด หรือแตะจุดสีเพื่อใช้ข้อมูลเหตุในเขต 13 หมู่บ้าน เลือกชื่อหมู่บ้านเพื่อซูมแล้วแตะตำแหน่งจริง</p>
 <MapView villages={villages} selected={village?.id??''} point={selected} targets={[...calls,...hot]} choose={choose}/>
 {selected&&<div role="status" className={'rounded-xl p-3 '+(village?'bg-teal-50 text-teal-950':'bg-amber-50 text-amber-950')}>
 <strong>{village?villageName(village):'อยู่นอกเขตหรือระบุหมู่บ้านไม่ได้ กรุณาตรวจหมุดและกรอกพื้นที่เอง'}</strong>
 <p className="text-sm">{selected.label} · {selected.lat.toFixed(6)}, {selected.lng.toFixed(6)}</p>
 <a className="mr-4 inline-block py-2 font-bold underline" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?api=1&destination='+selected.lat+','+selected.lng}>นำทางไปจุดนี้</a>
 <a href="#patrol-form" className="font-semibold underline lg:hidden">ไปกรอกผล</a></div>}
 </section>
}
