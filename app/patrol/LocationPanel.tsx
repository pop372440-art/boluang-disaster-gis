'use client'
import {assessment} from '@/lib/hotspot/boundary'
import Satellite from './Satellite'
import {geolocationFailureCopy,shouldRetryGeolocation} from '@/lib/weather/geolocation'
import dynamic from 'next/dynamic'
import {useEffect,useState,useRef} from 'react'
import {villageContexts} from '@/lib/gis/area-context'
import {parsePatrolCoordinates,locate,targetOf,villageName,type Target} from '@/lib/gis/patrol-location'
import blocks from '../../public/geojson/block.json'

const MapView=dynamic(()=>import('./PatrolMap'),{ssr:false,loading:()=><p>กำลังเปิดแผนที่…</p>})
export const villages=villageContexts(blocks)
type Row=Record<string,unknown>
type Props={mode:string;switchMode:(m:string)=>void;selected:Target|null;pick:(t:Target)=>void;reports:()=>Promise<Row[]>;busy:boolean}
export default function LocationPanel({mode,switchMode,selected,pick,reports,busy}:Props){
 const [calls,setCalls]=useState<Target[]>([]),[hot,setHot]=useState<Target[]>([])
 const [reportStatus,setReportStatus]=useState('กำลังโหลด'),[satStatus,setSatStatus]=useState('กำลังโหลด')
 const [loading,setLoading]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0)
 const [expanded,expand]=useState(false),[coords,setCoords]=useState('')
 const [testCount,setTestCount]=useState(0)
 const seq=useRef(0)
 useEffect(()=>{seq.current++;setLoading(false)},[selected])
 const village=selected&&assessment(selected.lat,selected.lng).inside?locate(selected,villages):null
 useEffect(()=>{
  let done=false
  setReportStatus('กำลังโหลด');setSatStatus('กำลังโหลด');setTestCount(0);setHot([]);setCalls([])
  const points=(rows:Row[],sat:boolean)=>rows.map(r=>targetOf(r,sat)).filter((p):p is Target=>!!p&&assessment(p.lat,p.lng).inside&&!!locate(p,villages)).sort((a,b)=>(b.timestamp??0)-(a.timestamp??0))
  void reports().then(rows=>{if(!done){setTestCount(rows.filter(r=>r.test).length);const items=points(rows.filter(r=>!r.test),false);setCalls(items);setReportStatus(items.length+' จุด')}}).catch(()=>{if(!done)setReportStatus('โหลดไม่ได้')})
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
  if(mode==='ประชาชนแจ้งเหตุ'&&p.source!==mode){setError('กรุณาเลือกจากรายการหรือแตะจุดสีน้ำเงิน');return}
  setCoords('')
  pick({...p,source:mode})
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
 const citizen=mode==='ประชาชนแจ้งเหตุ',sat=mode==='ดาวเทียม'
 const items=citizen?calls:sat?hot:[]
 const status=citizen?reportStatus:satStatus
 const hint=citizen?'เลือกเหตุจากรายการหรือแตะจุดสีน้ำเงิน':sat?'แตะจุดสีส้มหรือปักหมุดตามพิกัดที่ได้รับ':'ใช้ GPS หรือแตะแผนที่เพื่อปักหมุด'
 function age(t:Target){
  if(!t.timestamp)return ''
  const hours=Math.floor((Date.now()-t.timestamp)/3600000)
  return hours<0?'':hours<1?'ภายใน 1 ชม.':hours<24?hours+' ชม. ที่แล้ว':Math.floor(hours/24)+' วันก่อน'
 }
 return <section id="position-panel" tabIndex={-1} className="min-w-0 space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 shadow-sm">
 <div className="flex items-center justify-between"><h2 className="font-bold text-lg">ที่มาของภารกิจ</h2><button type="button" disabled={busy} className="min-h-10 px-2 font-semibold text-indigo-800" onClick={()=>{setLoading(false);setRefresh(v=>v+1)}}>โหลดเหตุใหม่</button></div>
 <div role="group" aria-label="ที่มาของภารกิจ" className="grid grid-cols-3 gap-2">
 {[[ 'ประชาชนแจ้งเหตุ','ประชาชน','แจ้งเหตุ'],['ลาดตระเวน','ลาดตระเวน','พบเอง'],['ดาวเทียม','ดาวเทียม','ตรวจพบ']].map(([id,line,sub])=>
 <button type="button" key={id} disabled={busy} aria-label={line+sub} aria-pressed={mode===id} onClick={()=>{
  if(mode===id)return
  seq.current++;setLoading(false);setError('');setCoords('');switchMode(id)
 }} className={'rounded-xl border py-2 text-sm font-bold shadow-sm '+(mode===id?'bg-indigo-700 text-white border-indigo-700':'bg-white text-slate-800 border-slate-200')}>{line}<br/>{sub}</button>)}
 </div>
 {citizen||sat?<div className="space-y-2 text-sm">
 <p role="status" className="font-semibold">{status==='0 จุด'?(sat?'ไม่พบจุดความร้อนใน 13 หมู่บ้านจากข้อมูลชุดล่าสุด':'ไม่มีเหตุในพื้นที่ให้เลือก'):'ในพื้นที่ 13 หมู่บ้าน · '+status}</p>
 {citizen&&testCount>0&&<p>ซ่อนรายการที่ระบุว่าทดสอบ {testCount} รายการ · ตรวจสอบได้ในระบบเจ้าหน้าที่</p>}
 {items.length>0&&<select aria-label="เลือกจุดปฏิบัติงาน" value="" disabled={busy} className="block min-h-12 w-full rounded-lg border border-indigo-200 bg-white p-2 text-slate-900" onChange={e=>choose(items[Number(e.target.value)])}>
 <option value="" disabled>เลือกจาก {items.length} จุด · ล่าสุดก่อน</option>
 {items.map((t,j)=><option key={j} value={j}>{[age(t),locate(t,villages)?.name,t.label,t.lat.toFixed(5),t.lng.toFixed(5)].join(' · ')}</option>)}</select>}
 {sat&&<div className="flex gap-2">
 <input className="min-w-0 flex-1 rounded-lg border border-indigo-200 p-2 bg-white" aria-label="พิกัดจาก LINE หรือ Excel" placeholder="วางละติจูด, ลองจิจูด" value={coords} onChange={e=>setCoords(e.target.value)}/>
 <button type="button" disabled={busy} className="rounded-lg bg-indigo-700 px-3 min-h-11 text-white font-bold" onClick={()=>{
 const pair=parsePatrolCoordinates(coords)
 if(pair)choose({...pair,source:mode,label:'พิกัดจากภายนอก'})
 else setError('ใส่ละติจูดและลองจิจูด เช่น 18.147371, 98.348538')
 }}>ใช้พิกัด</button></div>}
 </div>:<button disabled={busy||loading} type="button" onClick={gps} className="min-h-12 w-full rounded-xl bg-indigo-600 font-bold text-white shadow disabled:opacity-70">{loading?'กำลังหาตำแหน่ง…':'ใช้พิกัด GPS ปัจจุบัน'}</button>}
 {sat&&<Satellite zones={villages} choose={choose} selected={selected} refresh={refresh} busy={busy}/>}
 {error&&<p role="alert" className="text-rose-800">{error}</p>}
 <p className="text-sm text-slate-700">{hint} · ระบบเติมชื่อหมู่บ้านตามขอบเขตให้เอง</p>
 <div className={'patrol-map'+(expanded?' expanded':'')}>
 <MapView villages={villages} selected={village?.id??''} point={selected} targets={items} choose={choose}/>
 <div className="pointer-events-none absolute left-1/2 top-4 z-[801] hidden -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-5 py-3 text-sm font-semibold shadow xl:block">{village?villageName(village):selected?'ตรวจสอบตำแหน่งนอกเขต':hint}</div>
 <button type="button" className="patrol-expand absolute left-2 top-24 z-[802] rounded-lg bg-white px-3 py-3 text-sm font-bold shadow" onClick={()=>expand(!expanded)}>{expanded?'กลับฟอร์ม':'เต็มจอ'}</button>
 {expanded&&<p className="patrol-expand pointer-events-none absolute bottom-20 left-2 z-[801] max-w-[85%] rounded-lg bg-white p-2 text-sm">{error||(village?villageName(village):selected?'ตรวจสอบหมุดนอกเขต':hint)}</p>}
 </div>
 {selected&&<div role="status" className={'rounded-xl p-3 '+(village?'bg-teal-50 text-teal-950':'bg-amber-50 text-amber-950')}>
 <strong>{village?villageName(village):'อยู่นอกเขตหรือระบุหมู่บ้านไม่ได้ กรุณาตรวจหมุดและกรอกพื้นที่เอง'}</strong>
 <p className="text-sm">{selected.label} · {selected.lat.toFixed(6)}, {selected.lng.toFixed(6)}</p>
 <a className="mr-4 inline-block py-2 font-bold underline" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?api=1&destination='+selected.lat+','+selected.lng}>นำทางไปจุดนี้</a>
 <a href="#patrol-form" className="font-semibold underline lg:hidden">ไปกรอกผล</a></div>}
 </section>
}
