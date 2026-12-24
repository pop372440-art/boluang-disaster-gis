'use client'
import {useEffect,useState} from 'react'
import {assessment,bands} from '@/lib/hotspot/boundary'
import {satelliteName,fromFeed,maxAge} from '@/lib/hotspot/record'
import {utm,locate,villageName} from '@/lib/gis/patrol-location'
import type {VillageContext} from '@/lib/gis/area-context'

type Row=Record<string,unknown>&{latitude:number;longitude:number}
export function HotspotBands({points}:{points:Row[]}){
 const totals=[0,0,0,0]
 for(const p of points)if(Number.isFinite(p.latitude)&&Number.isFinite(p.longitude))totals[assessment(p.latitude,p.longitude).index]++
 return <div className="grid grid-cols-2 gap-2 text-sm text-slate-800">{bands.map((b,i)=>
 <div key={b.label} className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-2">
 <span className="h-3 w-3 rounded-full border border-black/10" style={{backgroundColor:b.color}}/>{b.label} <b className="ml-auto">{totals[i]}</b></div>)}</div>
}
export function InteractiveBands({points,villages,open,zoom,filter,select}:{points:Row[];villages:VillageContext[];open:(p:Row)=>void;zoom?:(p:Row)=>void;filter:number|null;select:(n:number|null)=>void}){
 const rows:Row[]=points.map(p=>({...p,latitude:Number(p.latitude),longitude:Number(p.longitude)}))
 const totals=bands.map(()=>0)
 const entries=rows.map(p=>{
  const zone=assessment(p.latitude,p.longitude)
  totals[zone.index]++
  return {p,zone,time:Date.parse(String(p.acquiredAt))}
 })
 const visible=entries.filter(x=>filter===-1||filter===x.zone.index).sort((a,b)=>(b.time||0)-(a.time||0))
 const link="inline-flex min-h-10 items-center rounded-lg border border-teal-700 px-2 font-semibold text-teal-900"
 return <div className="text-sm text-slate-800">
 <div className="grid grid-cols-2 gap-2">{bands.map((b,i)=>
 <button type="button" key={b.label} aria-pressed={filter===i} onClick={()=>{
  if(zoom&&i===0&&totals[i]===1){
   const hit=entries.find(x=>x.zone.index===i)
   if(hit){select(null);zoom(hit.p);open(hit.p);return}
  }
  select(filter===i?null:i)
 }} className="flex min-h-12 flex-wrap items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-2 hover:border-teal-600 aria-pressed:border-teal-700 aria-pressed:bg-teal-50">
 <span className="h-3 w-3 rounded-full border border-black/10" style={{backgroundColor:b.color}}/>{b.label} <b className="ml-auto underline">{totals[i]}</b></button>)}</div>
 {filter!==null&&<section className="mt-2">
 <div className="flex items-center justify-between"><strong>{filter===-1?'ทุกระยะ':bands[filter]?.label} · {visible.length} จุด</strong><button type="button" className="min-h-10 underline" onClick={()=>select(null)}>ปิดรายการ</button></div>
 {!visible.length&&<p role="status">ไม่พบจุดในช่วงนี้</p>}
 <div className="max-h-[48dvh] space-y-2 overflow-y-auto">{visible.map(({p,zone,time},idx)=>{
 const lat=p.latitude,lng=p.longitude,v=zone.inside?locate({lat,lng},villages):null
 return <article key={idx} className="rounded-lg border border-slate-200 bg-white p-3">
 <strong>{v?villageName(v):zone.label} · {zone.km.toFixed(2)} กม. จากแนวเขต</strong>
 <div>{Number.isFinite(time)?new Date(time).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'short'})+' น.':'ไม่ทราบเวลา'} · {satelliteName(String(p.satellite||''))||'ไม่ระบุดาวเทียม'}</div>
 <div className="mb-2 font-mono">{lat.toFixed(6)}, {lng.toFixed(6)}</div>
 <div className="flex flex-wrap gap-2"><button type="button" className={link} onClick={()=>{if(zone.inside)zoom?.(p);open(p)}}>รายละเอียด</button>
 {zoom?<button type="button" className={link} onClick={()=>zoom(p)}>ซูมไปจุดนี้</button>:<a className={link} href={'/?layer=hotspot&fireLat='+lat+'&fireLng='+lng}>เปิดแผนที่</a>}
 <a className={link} href={'https://www.google.com/maps?q='+lat+','+lng} target="_blank" rel="noreferrer">นำทาง</a></div>
 </article>})}</div></section>}
 </div>
}
type Place={province:string;district:string;tambon:string;name?:string}
const cache=new Map<string,Place>()
export default function HotspotDetail({point:p,villages}:{point:Row;villages:VillageContext[]}){
 const lat=Number(p.latitude),lng=Number(p.longitude),zone=assessment(lat,lng),xy=utm({lat,lng})
 const village=zone.inside?locate({lat,lng},villages):null
 const coords=lat.toFixed(6)+', '+lng.toFixed(6)
 const pick=(...keys:string[])=>{for(const k of keys){const v=p[k];if((typeof v==='string'||typeof v==='number')&&String(v).trim())return String(v).trim()}return ''}
 const [place,setPlace]=useState<Place|null>(cache.get(coords)||null)
 const [status,feedback]=useState('')
 const [loading,setLoading]=useState(false)
 const province=zone.inside?'เชียงใหม่':pick('จังหวัด','PROV_NAM_T','prov_name','province')||place?.province||''
 const district=zone.inside?'ฮอด':pick('อำเภอ','AMP_NAM_T','amp_name','district','amphoe')||place?.district||''
 const tambon=zone.inside?'บ่อหลวง':pick('ตำบล','TAM_NAM_T','tam_name','tambon','subdistrict')||place?.tambon||''
 const area=pick('ประเภทของพื้นที่','AREA_TYPE','area_type','lu_desc','forest_type','ประเภทป่าอนุรักษ์')
 const sat=satelliteName(pick('satellite')),ts=Date.parse(String(p.acquiredAt))
 const confidence=pick('confidence','CONFEDENCE')
 const grade=({n:'Nominal (ปกติ)',h:'High (สูง)',l:'Low (ต่ำ)'} as Record<string,string>)[confidence.toLowerCase()]||confidence
 const maps='https://www.google.com/maps?q='+lat+','+lng
 useEffect(()=>{
  if(zone.inside||place||(province&&district&&tambon))return
  const controller=new AbortController()
  setLoading(true)
  fetch('/api/geocode?mode=hotspot&lat='+lat+'&lng='+lng,{signal:controller.signal}).then(r=>r.json()).then(d=>{
   if(d.ok){cache.set(coords,d);setPlace(d)}
  }).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return ()=>controller.abort()
 },[zone.inside,coords,lat,lng,place,province,district,tambon])
 async function download(type:'xlsx'|'kml'){
  try{
   const {workbook,kml}=await import('@/lib/hotspot/files')
   const c=fromFeed(p)
   c[5]=xy.x||'';c[6]=xy.y||'';c[8]=tambon;c[9]=district;c[10]=province;c[11]=province==='เชียงใหม่'?'ภาคเหนือ':''
   c[12]=village?villageName(village):c[12]||tambon;c[19]=maps
   if(p.sample===true)c[12]='[ไฟล์ตัวอย่าง] '+c[12]
   const file=type==='xlsx'?new Blob([new Uint8Array(workbook(c))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}):new Blob([kml(c)],{type:'application/vnd.google-earth.kml+xml'})
   const a=document.createElement('a')
   a.download=(p.sample===true?'SAMPLE_':p.reference===true?'ARCHIVE_':'')+'Hotspot_'+c[1]+'_'+c[2].replace(':','')+'_'+lat+'_'+lng+'.'+type
   a.href=URL.createObjectURL(file);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }catch{feedback('ดาวน์โหลดไม่ได้ โปรดตรวจเวลาและข้อมูลต้นทาง')}
 }
 function patrol(){
  try{
   const id=crypto.randomUUID()
   sessionStorage.setItem('map-patrol',JSON.stringify({id,expires:Date.now()+1800000,point:p,province,district,tambon}))
   location.assign('/patrol?mapPoint='+id)
  }catch{feedback('โปรดคัดลอกพิกัดแล้วเปิดเมนูลาดตระเวน')}
 }
 const btn='flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white p-1 font-semibold text-slate-900'
 const unknown=loading?'กำลังค้นหา…':'ยังยืนยันไม่ได้'
 return <div className="overflow-y-auto bg-white text-sm text-slate-800" style={{width:'min(370px, 91vw)',maxHeight:'85dvh'}}>
 <div className="sticky top-0 bg-slate-900 pl-4 pr-10 py-3 font-bold text-white"><span className="mr-2 inline-block h-3 w-3 rounded-full" style={{backgroundColor:zone.color}}/>จุดความร้อน · {zone.label}</div>
 <div className="space-y-2 p-3">
 {p.reference===true&&<p className="rounded-lg bg-amber-100 p-2 font-bold text-amber-950">{String(p.source)} · ไม่ใช่เหตุปัจจุบัน</p>}
 <div className="font-semibold">ห่างแนวเขตตำบลบ่อหลวง ≈ {zone.km.toFixed(2)} กม.</div>
 <div>{village&&<strong>{villageName(village)}<br/></strong>}ต.{tambon||unknown} · อ.{district||unknown} · จ.{province||unknown}</div>
 {place&&<div className="text-xs text-slate-600">ที่อยู่โดยประมาณ © OpenStreetMap{(!tambon||!district)&&place.name?' · '+place.name:''}</div>}
 <div>ประเภทพื้นที่ · {area||'รอตรวจสอบชั้นข้อมูลพื้นที่'}</div>
 <div className="border-y border-slate-200 py-2">
 <strong>{sat||'ไม่ทราบดาวเทียม'} · {pick('source')||'ไม่ทราบแหล่งข้อมูล'}</strong>
 <div>{Number.isFinite(ts)?new Date(ts).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'short'})+' น. (ไทย)':'ไม่ทราบเวลาตรวจพบ'}</div>
 <div>ความเชื่อมั่น · {grade||'ต้นทางไม่ระบุ'}</div>
 <div className="text-xs font-semibold text-amber-900">{Date.now()-ts>maxAge?'เกิน 6 ชม. · ':''}รอตรวจสอบภาคสนาม ยังไม่ยืนยันไฟป่า</div>
 </div>
 <div className="select-text font-mono text-sm">LAT / LONG · {coords}<br/>{xy.x&&'UTM 47N · '+xy.x+' E '+xy.y+' N'}</div>
 <div className="grid grid-cols-2 gap-2">
 <a className={btn} href={maps} target="_blank" rel="noreferrer">Google Maps</a>
 <button className={btn} onClick={async()=>{try{await navigator.clipboard.writeText(coords);feedback('คัดลอกพิกัดแล้ว')}catch{feedback('เลือกตัวเลข LAT / LONG เพื่อคัดลอก')}}}>คัดลอกพิกัด</button>
 <button disabled={!Number.isFinite(ts)} className={btn} onClick={()=>download('xlsx')}>ดาวน์โหลด Excel</button>
 <button disabled={!Number.isFinite(ts)} className={btn} onClick={()=>download('kml')}>ดาวน์โหลด KML</button>
 {zone.inside&&!p.reference?<button className="col-span-2 min-h-11 rounded-lg bg-teal-800 font-bold text-white" onClick={patrol}>เปิดภารกิจลาดตระเวน</button>:<p className="col-span-2 rounded-lg bg-sky-50 p-3 font-semibold text-sky-900">ข้อมูลสาธารณะนอกเขตบ่อหลวง · ไม่แจ้ง LINE ทุกกลุ่ม</p>}
 </div>
 <span role="status">{status}</span>
 </div></div>
}
