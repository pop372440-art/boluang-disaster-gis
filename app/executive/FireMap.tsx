'use client'
import {useEffect,useRef} from 'react'
import type {Map as LeafMap} from 'leaflet'
import 'leaflet/dist/leaflet.css'
import blocks from '@/public/geojson/block.json'
import {villageContexts} from '@/lib/gis/area-context'
import {villageName} from '@/lib/gis/patrol-location'
import {confirmed,type Incident,type XY} from '@/lib/fire/model'
const zones=villageContexts(blocks)
export default function FireMap({rows,selection,counts,select,draw,points,append}:{rows:Incident[],selection:string,counts:Record<string,number>,select:(v:string)=>void,draw?:Incident,points?:XY[],append?:(p:XY)=>void}){
 const view=useRef<{center:XY,zoom:number}|null>(null)
 const el=useRef<HTMLDivElement>(null),map=useRef<LeafMap|null>(null)
 useEffect(()=>{
  let cancel=false
  import('leaflet').then(L=>{
   if(cancel||!el.current)return
   const m=map.current=L.map(el.current,{scrollWheelZoom:false})
   L.tileLayer(draw?'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}':'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:draw?'Esri':'© OpenStreetMap'}).addTo(m)
   const bounds=L.latLngBounds([])
   for(const v of zones){
    const name=villageName(v),n=counts[name]||0
    const layer=L.geoJSON(v.feature as GeoJSON.Feature,{interactive:!draw,style:{color:draw?'#ffdf60':'#115e59',weight:1.5,fillColor:n?'#ea580c':'#0d9488',fillOpacity:draw?0:n?0.52:0.09}}).addTo(m)
    if(!selection||selection===name)bounds.extend(layer.getBounds())
    if(!draw)layer.bindTooltip(name+' · ยืนยัน '+n+' เหตุ').on('click',()=>select(name))
   }
   if(draw){
    m.setView(view.current?.center||[draw.lat,draw.lng],view.current?.zoom||15)
    m.on("moveend",()=>{const c=m.getCenter();view.current={center:[c.lat,c.lng],zoom:m.getZoom()}})
    m.on('click',e=>append?.([e.latlng.lat,e.latlng.lng]))
   }else m.fitBounds(bounds,{padding:[8,8]})
   for(const r of rows){
    if(r.state==='clear')continue
    const color=confirmed(r.state)?'#dc2626':'#b45309'
    L.circleMarker([r.lat,r.lng],{radius:6,color:'white',weight:2,fillColor:color,fillOpacity:1,interactive:!draw}).addTo(m).bindTooltip(r.village).on('click',()=>select(r.keys[0]))
    if(!draw&&r.shape)L.polygon(r.shape,{color}).addTo(m)
   }
   if(draw&&points?.length){
    L.polygon(points,{color:'#22d3ee',interactive:false}).addTo(m)
    points.forEach(p=>L.circleMarker(p,{radius:4,color:'#fff',interactive:false}).addTo(m))
   }
  })
  return ()=>{cancel=true;map.current?.remove();map.current=null}
 },[rows,selection,counts,select,draw,points,append])
 return <div ref={el} className="relative z-0 h-80 rounded-lg bg-slate-100" aria-label="แผนที่ 13 หมู่บ้าน"/>
}
