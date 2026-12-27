'use client'
import type {Patrol} from '@/lib/staff/patrol'
import {assessment} from '@/lib/hotspot/boundary'
import {eventKey,active,type Mission} from '@/lib/staff/missions'
import {Claim,type Board} from './FieldTools'
import {satelliteName,feedTarget,maxAge,type Saved} from '@/lib/hotspot/record'
import {device,remember,saved,fieldHeaders,fieldData} from './device'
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
type Props={aerial:boolean;latest?:Patrol|null;records?:Patrol[];overview:boolean;closeOverview:()=>void;offline:boolean;board:Board;current?:Mission;update:(id?:string)=>Promise<void>;mode:string;switchMode:(m:string)=>void;selected:Target|null;pick:(t:Target)=>void;reports:()=>Promise<Row[]>;busy:boolean}
export default function LocationPanel({aerial,latest,records,overview,closeOverview,offline,board,current,update,mode,switchMode,selected,pick,reports,busy}:Props){
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  if(!overview)return
  const el=dialog.current!
  el.showModal()
  const prev=document.body.style.overflow
  document.body.style.overflow='hidden'
  return ()=>{el.close();document.body.style.overflow=prev}
 },[overview])
 const [calls,setCalls]=useState<Target[]>([]),[hot,setHot]=useState<Target[]>([])
 const [reportStatus,setReportStatus]=useState('กำลังโหลด'),[satStatus,setSatStatus]=useState('กำลังโหลด')
 const [loading,setLoading]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0)
 const [expanded,expand]=useState(false),[coords,setCoords]=useState('')
 const [testCount,setTestCount]=useState(0)
 const [checkedAt,setCheckedAt]=useState('')
 const [origin,setOrigin]=useState<{lat:number;lng:number}|null>(null)
 const [cached,setCached]=useState('')
 const seq=useRef(0)
 useEffect(()=>{seq.current++;setLoading(false)},[selected])
 const selectedBand=selected&&assessment(selected.lat,selected.lng)
 const village=selected&&selectedBand?.inside?locate(selected,villages):null
 const [notice,setNotice]=useState<{text:string;warning:boolean}|null>(null)
 useEffect(()=>{
  if(!selected){setNotice(null);return}
  const text=village?'อัปเดตพื้นที่: '+villageName(village):selectedBand?.inside?'ยังระบุหมู่บ้านไม่ได้ กรุณาตรวจสอบพื้นที่':'หมุดอยู่นอกเขตตำบลบ่อหลวง'
  setNotice({text,warning:!village})
 },[selected,village,selectedBand?.inside])
 useEffect(()=>{
  if(!notice)return
  const timer=window.setTimeout(()=>setNotice(null),3000)
  return ()=>window.clearTimeout(timer)
 },[notice])
 useEffect(()=>{
  let done=false
  function restore(){
   const prev=saved<{hot:Target[];at:number}>('points')
   setHot((prev?.hot||[]).filter(p=>assessment(p.lat,p.lng).inside));setCached(prev?new Date(prev.at).toLocaleString('th-TH'):'ไม่มีข้อมูลเดิม')
   setSatStatus('ข้อมูลที่เก็บไว้')
  }
  setCached('')
  if(device()&&!navigator.onLine){
   restore();setCalls([]);setReportStatus('ออฟไลน์ · ดูงานที่รับแล้วในเมนูติดตามภารกิจ')
   return ()=>{done=true}
  }
  setReportStatus('กำลังโหลด');setSatStatus('กำลังโหลด');setTestCount(0);setHot([]);setCalls([])
  const points=(rows:Row[],sat:boolean)=>rows.map(r=>targetOf(r,sat)).filter((p):p is Target=>!!p&&assessment(p.lat,p.lng).inside).sort((a,b)=>(b.timestamp??0)-(a.timestamp??0))
  void reports().then(rows=>{if(!done){setTestCount(rows.filter(r=>r.test).length);const items=points(rows.filter(r=>!r.test),false);setCalls(items);setReportStatus(items.length+' จุด')}}).catch(()=>{if(!done)setReportStatus('โหลดไม่ได้')})
  async function loadHot(){
   const headers=await fieldHeaders()
   const [feed,registered]=await Promise.allSettled([
    fetch('/api/environment/summary?latitude=18.1633&longitude=98.3744',{cache:'no-store'}).then(r=>r.json()),
    fetch('/api/staff/hotspots'+location.search,{headers,cache:'no-store'}).then(fieldData)])
   if(done)return
   const fire=feed.status==='fulfilled'?feed.value?.fire:null
   const rows:Saved[]=registered.status==='fulfilled'?registered.value?.data||[]:[]
   const ready=fire?.state==='ready'&&Array.isArray(fire.hotspots)
   const merged=points([...rows.filter(r=>r.eligible&&Date.now()-Date.parse(r.observed_at)<maxAge).map(feedTarget),...(ready?fire.hotspots:[])],true)
   const items=[...new Map(merged.map(t=>[eventKey(t)||t.label+t.lat+t.lng,t])).values()]
   if(!ready&&!items.length&&device()){restore();return}
   if(ready||items.length)remember('points',{hot:items,at:Date.now()})
   const id=new URLSearchParams(location.search).get('hotspot')
   const row=id&&rows.find(r=>r.id===id)
   if(device()&&row&&!selected){
    const t=targetOf(feedTarget(row),true)
    if(t){pick(t);window.history.replaceState(null,'','/patrol')}
   }
   setCheckedAt(ready?new Date().toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}):'');setHot(items)
   setSatStatus(ready?items.length+' จุด':'ดาวเทียมไม่พร้อม · แสดงเฉพาะทะเบียน')
  }
  void loadHot().catch(()=>{if(!done)setSatStatus('ข้อมูลไม่พร้อม')})
  const timer=setInterval(()=>setRefresh(n=>n+1),600000)
  return ()=>{done=true;clearInterval(timer);seq.current++}
 },[refresh,reports])
 useEffect(()=>{
  const reload=()=>setRefresh(n=>n+1)
  window.addEventListener('online',reload);window.addEventListener('offline',reload)
  return ()=>{window.removeEventListener('online',reload);window.removeEventListener('offline',reload)}
 },[])
 useEffect(()=>{
  if(!expanded)return
  function escape(e:KeyboardEvent){
   if(e.key==='Escape')expand(false)
  }
  window.addEventListener('keydown',escape)
  return ()=>window.removeEventListener('keydown',escape)
 },[expanded])
 function choose(p:Target){
  if(busy)return
  seq.current++;setLoading(false);setError('')
  if(mode==='ดาวเทียม'&&!assessment(p.lat,p.lng).inside){setNotice({text:'นอกเขตตำบลบ่อหลวง · ไม่ได้เปลี่ยนหมุด',warning:true});setError('จุดนอกเขตดูได้บนแผนที่สาธารณะเท่านั้น');return}
  if(mode==='ประชาชนแจ้งเหตุ'&&p.source!==mode){setError('กรุณาเลือกจากรายการหรือแตะจุดสีน้ำเงิน');return}
  setCoords('')
  pick({...p,source:mode})
  if(!expanded&&window.innerWidth<900)requestAnimationFrame(()=>document.getElementById('chosen-target')?.scrollIntoView({block:'center'}))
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
 const local=hot.filter(t=>assessment(t.lat,t.lng).inside)
 const items=citizen?calls:sat?local:[]
 const visible=items.filter(t=>!board.missions.some(m=>m.event_key===eventKey(t)&&m.mine&&!active(m)))
 const status=citizen?reportStatus:satStatus
 const hint=aerial?'แตะแผนที่เพื่อระบุเป้าหมายที่สำรวจ':citizen?'เลือกเหตุจากรายการหรือแตะจุดสีน้ำเงิน':sat?'เลือกจุดจากรายการหรือแผนที่':'ใช้ GPS หรือแตะแผนที่เพื่อปักหมุด'
 function age(t:Target){
  if(!t.timestamp)return ''
  const hours=Math.floor((Date.now()-t.timestamp)/3600000)
  return hours<0?'':hours<1?'ภายใน 1 ชม.':hours<24?hours+' ชม. ที่แล้ว':Math.floor(hours/24)+' วันก่อน'
 }
 return <section id="position-panel" tabIndex={-1} className="min-w-0 space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 shadow-sm">
 <div role="status" aria-atomic="true" className="pointer-events-none fixed inset-x-0 top-[max(10px,env(safe-area-inset-top))] z-[1600] !m-0 flex justify-center px-3 min-[900px]:justify-end min-[900px]:pr-16">
 {notice&&<div className={'flex max-w-full items-center gap-3 rounded-lg border bg-white px-4 py-3 text-base font-semibold shadow-lg '+(notice.warning?'border-orange-400 text-orange-900':'border-slate-200 text-slate-800')}>
 <span aria-hidden="true" className={'grid size-8 shrink-0 place-items-center rounded-full border-2 text-xl font-bold '+(notice.warning?'border-orange-500 text-orange-700':'border-sky-400 text-sky-700')}>{notice.warning?'!':'i'}</span>
 <span>{notice.warning?'':'📍 '}{notice.text}</span>
 </div>}
 </div>
 <div className="flex items-center justify-between"><h2 className="font-bold text-lg">ที่มาของภารกิจ</h2><button type="button" disabled={busy} className="min-h-10 px-2 font-semibold text-indigo-800" onClick={()=>{setLoading(false);setRefresh(v=>v+1)}}>โหลดเหตุใหม่</button></div>
 <div role="group" aria-label="ที่มาของภารกิจ" className="grid grid-cols-3 gap-2">
 {[[ 'ประชาชนแจ้งเหตุ','ประชาชน','แจ้งเหตุ'],['ลาดตระเวน','ลาดตระเวน','พบเอง'],['ดาวเทียม','ดาวเทียม','ตรวจพบ'],['โดรนลาดตระเวน','โดรน','ลาดตระเวน'],['คำสั่ง/ประสานหน่วยงาน','คำสั่ง /','ประสานงาน']].map(([id,line,sub])=>
 <button type="button" key={id} disabled={busy} aria-label={line+sub} aria-pressed={mode===id} onClick={()=>{
  if(mode===id)return
  seq.current++;setLoading(false);setError('');setCoords('');setNotice(null);switchMode(id)
 }} className={'rounded-xl border py-2 text-sm font-bold shadow-sm '+(mode===id?'bg-indigo-700 text-white border-indigo-700':'bg-white text-slate-800 border-slate-200')}>{line}<br/>{sub}<span className="mt-1 block text-xs">{id==='ลาดตระเวน'?'GPS':id==='ดาวเทียม'?(satStatus.includes('พร้อม')||satStatus.includes('กำลัง')?'ตรวจข้อมูล':local.length+' ในเขต'):id!=='ประชาชนแจ้งเหตุ'?'ปักหมุด':(reportStatus.includes('จุด')?calls.length+' เหตุ':reportStatus)}</span></button>)}
 </div>
 {sat&&cached&&<p className="text-sm font-bold text-amber-900">ข้อมูลที่เก็บไว้ · {cached} · อาจไม่เป็นปัจจุบัน</p>}
 {citizen||sat?<div className="space-y-2 text-sm">
 {citizen?<div>
 <p role="status">{status==='0 จุด'?'ไม่มีเหตุในเขตที่รอรับ':status} {testCount>0&&' · ซ่อนข้อมูลทดสอบ '+testCount+' รายการ'}</p>
 <button className="min-h-10 underline" type="button" onClick={()=>navigator.geolocation?.getCurrentPosition(p=>setOrigin({lat:p.coords.latitude,lng:p.coords.longitude}),()=>setError('ไม่สามารถวัดระยะจากเครื่องนี้ได้'))}>ดูระยะจากฉัน</button>
 </div>:<div>
 <p className="font-bold text-teal-900">ตำบลบ่อหลวง · 13 หมู่บ้าน</p>
 <p role="status">{status.endsWith('จุด')?(local.length?'พบจุดในเขต '+local.length+' จุด':'ไม่พบจุดความร้อนในเขตตำบลบ่อหลวงจากชุดล่าสุด'):status}</p>
 {checkedAt&&status.endsWith('จุด')&&<p className="text-xs">ตรวจสอบล่าสุด {checkedAt} น.</p>}
 <a href="/?layer=hotspot" target="_blank" rel="noreferrer" className="inline-block py-2 underline">ดูข้อมูลนอกเขตบนแผนที่สาธารณะ</a></div>}
 <div className="max-h-52 space-y-2 overflow-y-auto">
 {visible.map((t,j)=>{
  const z=assessment(t.lat,t.lng),v=z.inside?locate(t,villages):null
  const assigned=board.missions.filter(m=>m.event_key===eventKey(t)&&active(m)).length
  const distance=origin?Math.hypot((origin.lat-t.lat)*110.7,(origin.lng-t.lng)*105.7):null
  return <button type="button" key={j} disabled={busy} onClick={()=>choose(t)} className="block w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm" style={{borderLeft:'5px solid '+(sat?z.color:'#2563eb')}}>
  <strong>{v?villageName(v):z.label+' · '+z.km.toFixed(2)+' กม.'}</strong>
  <span className="block">{sat?satelliteName(t.extra?.satellite||'')+' · '+(t.extra?.observed||'').replace('T',' '):t.label} · {age(t)}</span>
  <span className="text-xs text-slate-600">{assigned?'มีทีมรับแล้ว '+assigned+' ชุด':'รอรับภารกิจ'}{t.hasImage?' · มีภาพประกอบ':''}{citizen&&distance!==null?' · จากคุณ ≈ '+distance.toFixed(1)+' กม.':''}</span>
  </button>
 })}
 </div>
 <details><summary className="cursor-pointer py-2 font-semibold">เลือกรายการแบบย่อ{sat?' / วางพิกัดจาก LINE':''}</summary>
 {visible.length>0&&<select aria-label="เลือกจุดปฏิบัติงาน" value="" disabled={busy} className="mb-2 min-h-11 w-full rounded bg-white" onChange={e=>choose(visible[Number(e.target.value)])}><option value="" disabled>เลือกจาก {visible.length} จุด</option>{visible.map((t,i)=><option key={i} value={i}>{t.label} · {t.lat}, {t.lng}</option>)}</select>}
 {sat&&<div className="flex gap-2">
 <input className="min-w-0 flex-1 rounded-lg border border-indigo-200 p-2 bg-white" aria-label="พิกัดจาก LINE หรือ Excel" placeholder="วางละติจูด, ลองจิจูด" value={coords} onChange={e=>setCoords(e.target.value)}/>
 <button type="button" disabled={busy} className="rounded-lg bg-indigo-700 px-3 min-h-11 text-white font-bold" onClick={()=>{
 const pair=parsePatrolCoordinates(coords)
 if(pair)choose({...pair,source:mode,label:'พิกัดจากภายนอก'})
 else setError('ใส่ละติจูดและลองจิจูด เช่น 18.147371, 98.348538')
 }}>ใช้พิกัด</button></div>}
 </details></div>:aerial?null:<button disabled={busy||loading} type="button" onClick={gps} className="min-h-12 w-full rounded-xl bg-indigo-600 font-bold text-white shadow disabled:opacity-70">{loading?'กำลังหาตำแหน่ง…':'ใช้พิกัด GPS ปัจจุบัน'}</button>}
 {sat&&!board.device&&<details><summary className="cursor-pointer py-2 text-sm font-semibold">ทะเบียนดาวเทียม / นำเข้า Excel</summary><Satellite zones={villages} choose={choose} selected={selected} refresh={refresh} busy={busy}/></details>}
 {selected&&<div id="chosen-target" role="status" className={'rounded-xl p-3 '+(village?'bg-teal-50 text-teal-950':'bg-amber-50 text-amber-950')}>
 <strong>{village?villageName(village):selectedBand?.inside?'ในเขต · โปรดระบุชื่อพื้นที่':selectedBand?.label}</strong>
 <p className="text-sm">{selected.label} · {selected.lat.toFixed(6)}, {selected.lng.toFixed(6)}</p>
 {offline?<p className="text-sm font-bold">ออฟไลน์ · รับงานและอัปเดตสถานะที่ศูนย์เมื่อออนไลน์</p>:<Claim board={board} target={selected} current={current} onUpdate={update}/>}
 <a className="mr-4 inline-block py-2 font-bold underline" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?api=1&destination='+selected.lat+','+selected.lng}>นำทางไปจุดนี้</a>
 <a href="#patrol-form" className="font-semibold underline">ไปกรอกผล</a></div>}
 {error&&<p role="alert" className="text-rose-800">{error}</p>}
 <p className="text-sm text-slate-700">{hint} · ระบบเติมชื่อหมู่บ้านตามขอบเขตให้เอง</p>
 <div style={expanded?{position:'fixed',inset:0,height:'100dvh',minHeight:0,borderRadius:0,zIndex:1500}:undefined} className={'patrol-map'+(expanded?' expanded':'')}>
 <MapView latest={latest} records={records} villages={villages} selected={village?.id??''} point={selected} targets={visible} choose={choose}/>
 {!selected&&<div className="pointer-events-none absolute left-1/2 top-4 z-[801] hidden -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-white/95 px-5 py-2.5 text-sm font-bold text-slate-700 shadow xl:flex">
 <svg aria-hidden="true" className="size-5 text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1116 0Z"/><circle cx="12" cy="10" r="3"/></svg>
 เลื่อนแผนที่เพื่อปักหมุด</div>}
 <button type="button" aria-expanded={expanded} className="absolute left-2 top-24 z-[802] flex min-h-11 items-center gap-2 rounded-lg bg-white px-3 text-sm font-bold text-teal-900 shadow-md" onClick={()=>expand(v=>!v)}>
 <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={expanded?'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6':'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6'}/></svg>
 {expanded?'กลับหน้าปกติ':'ขยายเต็มจอ'}</button>
 {expanded&&(error||!selected||!selectedBand?.inside)&&<p className="patrol-expand pointer-events-none absolute bottom-20 left-2 z-[801] max-w-[85%] rounded-lg bg-white p-2 text-sm">{error||(selected?'ตรวจสอบหมุดนอกเขต':hint)}</p>}
 </div>
 {overview&&<dialog ref={dialog} aria-label="แผนที่ภาพรวมบ่อหลวง" onCancel={e=>{e.preventDefault();closeOverview()}}
 className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-white p-0">
 <div className="flex h-full flex-col">
 <div className="px-3 py-2 text-center text-sm font-semibold">ภาพรวมบ่อหลวง · ดูอย่างเดียว{offline?' · ออฟไลน์':''}
 <p className="text-xs text-slate-600">จุดสีเขียว ภารกิจ · จุดสีน้ำเงิน ประชาชนแจ้งเหตุ · จุดสีส้ม/แดง ดาวเทียม{selected?' · วงเล็ก จุดที่เลือก':''}</p></div>
 <div className="relative isolate min-h-0 flex-1 [&_.leaflet-container]:h-full">
 <MapView latest={latest} records={records} overview villages={villages} selected={village?.id??''} point={selected} targets={[...calls,...hot]} choose={()=>{}}/>
 </div>
 <div className="p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
 <button type="button" className="min-h-14 w-full rounded-xl bg-teal-700 text-lg font-bold text-white" onClick={closeOverview}>← กลับไปปฏิบัติภารกิจ</button>
 </div></div></dialog>}
 </section>
}

