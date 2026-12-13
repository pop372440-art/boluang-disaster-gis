'use client'

import 'leaflet/dist/leaflet.css'
import {useEffect,useState,type ReactNode} from 'react'
import {MapContainer,TileLayer,Marker,GeoJSON,useMapEvents} from 'react-leaflet'
import L from 'leaflet'
import {fieldVillages,fieldVillage} from '@/lib/gis/field-villages'
import {villageName,type Point} from '@/lib/gis/patrol-location'
import boundary from '../../public/geojson/boluang.json'

type Props = {
  point:Point|null
  onPick:(point:Point)=>void
  mapRef?:(map:L.Map|null)=>void
  hint?:string
  children?:ReactNode
}
const bounds=L.geoJSON(boundary as GeoJSON.GeoJsonObject).getBounds()
const pin=L.divIcon({
  className:'field-pin',iconSize:[36,46],iconAnchor:[18,45],
  html:'<svg width="36" height="46" viewBox="0 0 36 46" style="filter:drop-shadow(0 2px 3px #0007)" aria-hidden="true"><path fill="#e11d48" stroke="white" stroke-width="2" d="M18 44C14 38 2 27 2 18a16 16 0 0 1 32 0c0 9-12 20-16 26Z"/><circle cx="18" cy="18" r="7" fill="white"/></svg>'
})

function Layers({point,onPick,children}:Props){
  const [offline,setOffline]=useState(!navigator.onLine)
  const [fallback,setFallback]=useState(false)
  const [satellite,setSatellite]=useState(true)
  const [zones,setZones]=useState(true)
  const [border,setBorder]=useState(true)
  const [labels,setLabels]=useState(false)
  const [zoom,setZoom]=useState(13)
  const selected=fieldVillage(point)
  const map=useMapEvents({
    click(e){onPick({lat:e.latlng.lat,lng:e.latlng.lng})},
    zoomend(e){setZoom(e.target.getZoom())},
  })
  useEffect(()=>{
    const observer=new ResizeObserver(()=>map.invalidateSize({animate:false}))
    observer.observe(map.getContainer())
    const change=()=>{setOffline(!navigator.onLine);setFallback(false)}
    window.addEventListener('online',change)
    window.addEventListener('offline',change)
    return ()=>{
      observer.disconnect()
      window.removeEventListener('online',change)
      window.removeEventListener('offline',change)
    }
  },[map])
  const bright=satellite&&!offline
  const toggles=[
    {name:'ภาพดาวเทียม',active:satellite,change:setSatellite},
    {name:'ขอบเขตตำบล',active:border,change:setBorder},
    {name:'13 หมู่บ้าน',active:zones,change:setZones},
    {name:'ชื่อหมู่บ้าน',active:labels,change:setLabels},
  ]
  return <>
    {!offline&&(!satellite
      ? <TileLayer key="streets" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap contributors" maxNativeZoom={19} maxZoom={20}/>
      : fallback
        ? <TileLayer key="esri" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution="Esri World Imagery" maxNativeZoom={18} maxZoom={20}/>
        : <TileLayer key="hybrid" url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}" attribution="© Google Maps" maxZoom={20} eventHandlers={{tileerror:()=>setFallback(true)}}/>)}
    {zones&&fieldVillages.map(v=><GeoJSON key={v.id} interactive={false} data={v.feature as unknown as GeoJSON.Feature}
      style={{color:v.id===selected?.id?'#ffaf24':bright?'#fde047':'#374151',weight:v.id===selected?.id?3:2.5,
        dashArray:v.id===selected?.id?'':'5, 5',fillOpacity:v.id===selected?.id?0.13:offline?0.16:0,
        fillColor:v.id===selected?.id?'#f59e0b':String(v.feature.properties.fill)}}/>)}
    {border&&<GeoJSON data={boundary as GeoJSON.GeoJsonObject} interactive={false} style={{color:bright?'#fde047':'#165d86',weight:2,dashArray:'5, 5',fill:false}}/>}
    {zones&&(offline||labels)&&fieldVillages.map(v=><Marker key={v.id} position={[v.lat,v.lng]} interactive={false} keyboard={false}
      icon={L.divIcon({className:'patrol-zone',iconSize:[0,0],html:'<span style="display:inline-block;pointer-events:none;transform:translate(-50%,-50%);background:white;color:#164e63;padding:1px 4px;border-radius:5px;font-weight:bold;white-space:nowrap">'+(zoom>=13?v.name:'ม.'+v.feature.properties.moo)+'</span>'})}/>)}
    {children}
    {point&&<Marker position={[point.lat,point.lng]} icon={pin} interactive={false} keyboard={false} zIndexOffset={800}/>}
    <details ref={node=>{if(node){L.DomEvent.disableClickPropagation(node);L.DomEvent.disableScrollPropagation(node)}}}
      className="absolute right-3 top-3 z-[805] rounded-xl bg-white text-sm font-semibold text-slate-900 shadow-lg">
      <summary className="cursor-pointer list-none p-3 text-center" aria-label="ชั้นแผนที่" title="ชั้นแผนที่">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="inline-block" aria-hidden="true"><path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/></svg>
      </summary>
      <div className="grid max-h-[min(50dvh,245px)] gap-1 overflow-auto px-3 pb-3">
        {point&&<button type="button" className="min-h-11 rounded-lg bg-rose-50 text-rose-800" onClick={e=>{map.setView([point.lat,point.lng],Math.max(15,map.getZoom()));e.currentTarget.closest('details')?.removeAttribute('open')}}>กลับไปที่หมุด</button>}
        {toggles.map(t=><label key={t.name} className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={t.active} disabled={offline&&t.name==='ภาพดาวเทียม'} onChange={e=>t.change(e.target.checked)}/>{t.name}</label>)}
        <button type="button" className="min-h-11 rounded-lg bg-indigo-50 text-indigo-800" onClick={e=>{map.fitBounds(bounds,{padding:[14,14]});e.currentTarget.closest('details')?.removeAttribute('open')}}>ดูทั้งตำบล</button>
        <select aria-label="ซูมไปหมู่บ้าน" value="" className="min-h-11 max-w-52 rounded-lg border bg-white px-2" onChange={e=>{
          const v=fieldVillages.find(v=>v.id===e.target.value)
          if(v)map.fitBounds(L.geoJSON(v.feature as unknown as GeoJSON.Feature).getBounds(),{padding:[18,18]})
          e.currentTarget.closest('details')?.removeAttribute('open')
        }}>
          <option value="" disabled>ซูมไปหมู่บ้าน</option>
          {fieldVillages.map(v=><option key={v.id} value={v.id}>{villageName(v)}</option>)}
        </select>
      </div>
    </details>
  </>
}

export default function FieldMap(props:Props){
  const village=fieldVillage(props.point)
  const text=village?villageName(village):props.point?'ตรวจสอบพื้นที่ของหมุด':props.hint||'แตะแผนที่เพื่อปักหมุด'
  return <div className="relative h-full w-full isolate">
    <MapContainer center={[18.1633,98.3744]} zoom={13} zoomSnap={0.25} maxZoom={20} ref={props.mapRef} className="h-full w-full cursor-crosshair">
      <Layers {...props}/>
    </MapContainer>
    <div className="pointer-events-none absolute top-4 left-1/2 z-[801] flex w-max max-w-[calc(100%-124px)] -translate-x-1/2 items-center gap-2 rounded-full border border-slate-100 bg-white/95 px-3 py-2.5 text-center text-xs font-bold text-slate-700 shadow-lg md:px-5 md:text-sm" role="status">
      <svg className="shrink-0 text-indigo-600" width="19" height="19" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
      {text}
    </div>
  </div>
}
