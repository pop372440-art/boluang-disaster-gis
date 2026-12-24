'use client'
import type {Patrol} from '@/lib/staff/patrol'
import 'leaflet/dist/leaflet.css'
import {MapContainer,GeoJSON,TileLayer,CircleMarker,Popup,Tooltip,useMapEvents} from 'react-leaflet'
import {assessment} from '@/lib/hotspot/boundary'
import L from 'leaflet'
import {useEffect,useRef,useState} from 'react'
import type {VillageContext} from '@/lib/gis/area-context'
import {locate,villageName,type Point,type Target} from '@/lib/gis/patrol-location'
import {fieldHeaders,fieldData} from './device'
import boundary from '../../public/geojson/boluang.json'

type Props={latest?:Patrol|null;records?:Patrol[];overview?:boolean;villages:VillageContext[];selected:string;point:Point|null;targets:Target[];choose:(t:Target)=>void}
function Layers({latest,records,overview,villages,selected,point,targets,choose}:Props){
 const [show,setShow]=useState(false)
 const pin=useRef<L.CircleMarker|null>(null)
 const [photo,setPhoto]=useState<{id:string;src:string}|null>(null)
 const request=useRef(0)
 async function view(id:string){
  const token=++request.current
  setPhoto({id,src:''})
  try{
   const data=await fieldData(await fetch('/api/staff/patrol?photo='+encodeURIComponent(id),{headers:await fieldHeaders(),cache:'no-store'}))
   if(!data.photo)throw Error()
   if(token===request.current)setPhoto({id,src:'data:image/jpeg;base64,'+data.photo})
  }catch{if(token===request.current)setPhoto({id,src:'error'})}
 }
 const [offline,setOffline]=useState(!navigator.onLine)
 useEffect(()=>{
  const change=()=>setOffline(!navigator.onLine)
  window.addEventListener('online',change);window.addEventListener('offline',change)
  return ()=>{window.removeEventListener('online',change);window.removeEventListener('offline',change)}
 },[])
 const [visible,setVisible]=useState(true),[border,setBorder]=useState(true),[sat,setSat]=useState(true)
 // Keep the viewport steady after a mouse click, just as on Report.
 const clicked=useRef<Point|null>(null)
 const map=useMapEvents({
  click(e){
   if(overview)return
   const {lat,lng}=e.latlng
   const event=e.originalEvent as PointerEvent
   clicked.current=event.pointerType==='touch'||(!event.pointerType&&!window.matchMedia('(any-pointer:fine)').matches)?null:{lat,lng}
   choose({lat,lng,source:'ลาดตระเวน',label:'แตะแผนที่'})
  }
 })
 useEffect(()=>{
  const observer=new ResizeObserver(()=>map.invalidateSize({animate:false}))
  observer.observe(map.getContainer())
  return ()=>observer.disconnect()
 },[map])
 const all=()=>map.fitBounds(L.geoJSON(boundary as GeoJSON.GeoJsonObject).getBounds(),{padding:[12,12],animate:false})
 useEffect(()=>{
 const last=clicked.current
 clicked.current=null
 if(point&&last&&Math.abs(point.lat-last.lat)<0.000001&&Math.abs(point.lng-last.lng)<0.000001)return
 if(point&&!overview)map.setView([point.lat,point.lng],Math.max(14,map.getZoom()),{animate:false})
 else map.fitBounds(L.geoJSON(boundary as GeoJSON.GeoJsonObject).getBounds(),{padding:[12,12],animate:false})},[map,point,overview])
 useEffect(()=>{
  if(!latest||point&&!overview||!pin.current)return
  map.setView([latest.lat,latest.lng],15,{animate:false})
  const marker=pin.current
  const frame=requestAnimationFrame(()=>marker.bringToFront().openPopup())
  return ()=>cancelAnimationFrame(frame)
 },[map,latest,point,overview])
 return <>
 {offline?null:sat?<TileLayer key="sat" url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}" attribution="© Google Maps" maxZoom={20}/>:<TileLayer key="street" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap contributors" maxNativeZoom={19} maxZoom={20}/>}
 {visible&&villages.map(v=><GeoJSON key={v.id} interactive={false} data={v.feature as unknown as GeoJSON.Feature} style={{weight:selected===v.id?3:2.5,color:selected===v.id?'#ffb020':sat&&!offline?'#fde047':'#374151',dashArray:selected===v.id?'':'5 5',fillColor:selected===v.id?'#ff8c00':String(v.feature.properties.fill),fillOpacity:selected===v.id?0.16:offline?0.15:0}}/>)}
 {border&&<GeoJSON data={boundary as GeoJSON.GeoJsonObject} interactive={false} style={{color:sat&&!offline?'#fde047':'#165d86',weight:2,dashArray:'5 5',fill:false}}/>}
 {targets.map((t,i)=><CircleMarker key={i} center={[t.lat,t.lng]} radius={11} bubblingMouseEvents={false} pathOptions={{color:'white',weight:2,fillOpacity:1,fillColor:t.source==='ดาวเทียม'?assessment(t.lat,t.lng).color:'#2563eb'}} eventHandlers={overview?{}:{click:()=>choose(t)}}><Tooltip>{t.label}</Tooltip></CircleMarker>)}
 {[...(show?records??[]:[]).filter(p=>p.id!==latest?.id),...(latest&&(!point||overview||show)?[latest]:[])].map(p=>{
 if(!assessment(p.lat,p.lng).inside)return null
 const v=locate(p,villages),fresh=p.id===latest?.id
 const coords=Number(p.lat).toFixed(6)+', '+Number(p.lng).toFixed(6)
 const img=photo?.id===p.id?photo.src:null
 return <CircleMarker key={p.id} ref={fresh?pin:undefined} center={[p.lat,p.lng]} radius={fresh?12:8} bubblingMouseEvents={false} pathOptions={{color:'white',weight:3,fillColor:fresh?'#047857':'#0f766e',fillOpacity:1}}
 eventHandlers={{popupopen:()=>void view(p.id)}}>
 <Popup minWidth={185} maxWidth={235} maxHeight={245} autoPanPadding={[15,25]}>
 <strong>{fresh?'บันทึกแล้ว · ':''}{v?villageName(v):'รอตรวจสอบแนวเขตหมู่บ้าน'}</strong><br/>
 {new Date(p.occurred_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})}<br/>{p.result}<br/>
 <a target="_blank" rel="noreferrer" href={'https://www.google.com/maps?q='+p.lat+','+p.lng}>นำทาง · {coords}</a>
 {img==='error'?<button type="button" className="block underline" onClick={()=>void view(p.id)}>โหลดภาพไม่ได้ · ลองใหม่</button>:img?<img src={img} alt="ภาพภารกิจ" style={{width:'100%',height:95,objectFit:'contain'}}/>:<div>กำลังโหลดภาพ…</div>}
 <details><summary className="cursor-pointer font-bold text-teal-800">ดูรายละเอียดภารกิจ</summary>
 {p.area}<br/>กำลังพล {p.team_size} นาย<br/>อุปสรรค {p.obstacles||'ไม่ได้ระบุ'}<br/>เลขภารกิจ {p.id.slice(0,12).toUpperCase()}
 {img&&img!=='error'&&<img src={img} alt="ภาพขยาย" style={{width:'100%'}}/>}</details>
 </Popup></CircleMarker>
 })}
 {point&&<CircleMarker center={[point.lat,point.lng]} radius={8} interactive={false} pathOptions={{color:'white',weight:3,fillColor:assessment(point.lat,point.lng).color,fillOpacity:1}}/>}
 <details ref={node=>{if(node)L.DomEvent.disableClickPropagation(node)}} className="absolute right-2 top-2 z-[800] text-sm font-semibold text-slate-900">
 <summary aria-label="เครื่องมือแผนที่" title="เครื่องมือแผนที่" className="ml-auto grid size-10 cursor-pointer list-none place-items-center rounded-lg bg-white shadow">
 <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>
 </summary>
 <div className="mt-1 grid gap-1 rounded-lg bg-white p-1 shadow">
 {[[sat,'ดาวเทียม',()=>setSat(!sat)],[border,'ขอบเขตตำบล',()=>setBorder(!border)],[visible,'13 หมู่บ้าน',()=>setVisible(!visible)]].map(([active,label,toggle])=><button key={String(label)} type="button" aria-pressed={!!active} onClick={toggle as ()=>void} className="min-h-10 rounded-lg bg-white px-3 text-left shadow">{active?'✓ ':'○ '}{String(label)}</button>)}
 <button type="button" className="min-h-10 rounded-lg bg-white shadow" onClick={all}>ดูทั้งตำบล</button>

 {records&&<button type="button" className="min-h-10 rounded-lg bg-white px-2 shadow" aria-pressed={show} onClick={()=>setShow(!show)}>{show?'✓ ':'○ '}ประวัติเพิ่มเติม ({records.filter(p=>p.id!==latest?.id&&assessment(p.lat,p.lng).inside).length})</button>}
 <select aria-label="ซูมไปหมู่บ้าน" value="" className="max-w-48 rounded-lg bg-white p-2 text-base text-slate-900 shadow" onChange={e=>{
  const v=villages.find(item=>item.id===e.target.value)
  if(v)map.fitBounds(L.geoJSON(v.feature as unknown as GeoJSON.Feature).getBounds(),{padding:[18,18],animate:false})
 }}>
 <option value="" disabled>ซูมไปหมู่บ้าน</option>
 {villages.map(v=><option key={v.id} value={v.id}>{villageName(v)}</option>)}
 </select></div>
 </details>
 </>
}
export default function PatrolMap(props:Props){
 return <MapContainer center={[18.1633,98.3744]} zoom={11} zoomSnap={0.25} maxZoom={20} scrollWheelZoom className="isolate cursor-crosshair"><Layers {...props}/></MapContainer>
}
