'use client'
import type {Patrol} from '@/lib/staff/patrol'
import 'leaflet/dist/leaflet.css'
import {MapContainer,GeoJSON,TileLayer,CircleMarker,Popup,Tooltip,useMapEvents} from 'react-leaflet'
import {assessment} from '@/lib/hotspot/boundary'
import L from 'leaflet'
import {useEffect,useRef,useState} from 'react'
import type {VillageContext} from '@/lib/gis/area-context'
import {locate,villageName,type Point,type Target} from '@/lib/gis/patrol-location'
import boundary from '../../public/geojson/boluang.json'

type Props={records?:Patrol[];overview?:boolean;villages:VillageContext[];selected:string;point:Point|null;targets:Target[];choose:(t:Target)=>void}
function Layers({records,overview,villages,selected,point,targets,choose}:Props){
 const [show,setShow]=useState(false)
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
 return <>
 {offline?null:sat?<TileLayer key="sat" url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}" attribution="© Google Maps" maxZoom={20}/>:<TileLayer key="street" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap contributors" maxNativeZoom={19} maxZoom={20}/>}
 {visible&&villages.map(v=><GeoJSON key={v.id} interactive={false} data={v.feature as unknown as GeoJSON.Feature} style={{weight:selected===v.id?3:2.5,color:selected===v.id?'#ffb020':sat&&!offline?'#fde047':'#374151',dashArray:selected===v.id?'':'5 5',fillColor:selected===v.id?'#ff8c00':String(v.feature.properties.fill),fillOpacity:selected===v.id?0.16:offline?0.15:0}}/>)}
 {border&&<GeoJSON data={boundary as GeoJSON.GeoJsonObject} interactive={false} style={{color:sat&&!offline?'#fde047':'#165d86',weight:2,dashArray:'5 5',fill:false}}/>}
 {show&&records?.map(p=>{
 if(!assessment(p.lat,p.lng).inside)return null
 const v=locate(p,villages)
 return <CircleMarker key={p.id} center={[p.lat,p.lng]} radius={9} bubblingMouseEvents={false} pathOptions={{color:'white',weight:2,fillColor:'#0f766e',fillOpacity:1}}>
 <Popup><strong>{v?villageName(v):'รอตรวจสอบแนวเขตหมู่บ้าน'}</strong><br/>{new Date(p.occurred_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})}<br/>{p.result}</Popup></CircleMarker>
 })}
 {targets.map((t,i)=><CircleMarker key={i} center={[t.lat,t.lng]} radius={11} bubblingMouseEvents={false} pathOptions={{color:'white',weight:2,fillOpacity:1,fillColor:t.source==='ดาวเทียม'?assessment(t.lat,t.lng).color:'#2563eb'}} eventHandlers={overview?{}:{click:()=>choose(t)}}><Tooltip>{t.label}</Tooltip></CircleMarker>)}
 {point&&<CircleMarker center={[point.lat,point.lng]} radius={8} interactive={false} pathOptions={{color:'white',weight:3,fillColor:assessment(point.lat,point.lng).color,fillOpacity:1}}/>}
 <details ref={node=>{if(node)L.DomEvent.disableClickPropagation(node)}} className="absolute right-2 top-2 z-[800] text-sm font-semibold text-slate-900">
 <summary aria-label="เครื่องมือแผนที่" title="เครื่องมือแผนที่" className="ml-auto grid size-10 cursor-pointer list-none place-items-center rounded-lg bg-white shadow">
 <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>
 </summary>
 <div className="mt-1 grid gap-1 rounded-lg bg-white p-1 shadow">
 {[[sat,'ดาวเทียม',()=>setSat(!sat)],[border,'ขอบเขตตำบล',()=>setBorder(!border)],[visible,'13 หมู่บ้าน',()=>setVisible(!visible)]].map(([active,label,toggle])=><button key={String(label)} type="button" aria-pressed={!!active} onClick={toggle as ()=>void} className="min-h-10 rounded-lg bg-white px-3 text-left shadow">{active?'✓ ':'○ '}{String(label)}</button>)}
 <button type="button" className="min-h-10 rounded-lg bg-white shadow" onClick={all}>ดูทั้งตำบล</button>

 {records&&<button type="button" className="min-h-10 rounded-lg bg-white px-2 shadow" aria-pressed={show} onClick={()=>setShow(!show)}>{show?'✓ ':'○ '}ประวัติหน้าปัจจุบัน ({records.filter(p=>assessment(p.lat,p.lng).inside).length})</button>}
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
