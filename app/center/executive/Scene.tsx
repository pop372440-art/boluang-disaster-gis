'use client'
import {useEffect,useRef} from 'react'
import {confirmed,states,type Incident} from '@/lib/fire/model'
import {villageName} from '@/lib/gis/patrol-location'
import {zones,corner,type Cell,type Spot} from './analysis'
import boundary from '../../../public/geojson/boluang.json' with {type:'json'}
import type {Weather} from './feed'
import {type Forest,colour,visible,forestDetails} from './forests'

export const layers={zone:'เขต 13 หมู่บ้าน',hot:'จุดความร้อน',burn:'รอยเผาไหม้',park:'เขตอนุรักษ์',reserve:'ป่าสงวน',citizen:'ประชาชนแจ้งเหตุ',patrol:'ภารกิจและลาดตระเวน',air:'PM2.5 และลม'}
export type Flags=Record<keyof typeof layers,boolean>
type Props={village:string,select:(key:string)=>void,rows:Incident[],counts:Record<string,number>,hot:Spot[],burn:Cell[],flags:Flags,sky?:Weather,base:string,forests?:Forest[],focus?:string}
export default function Scene({village,select,rows,counts,hot,burn,flags,sky,base,forests,focus}:Props){
 const el=useRef<HTMLDivElement>(null)
 const pick=useRef(select)
 useEffect(()=>{pick.current=select},[select])
 const view=useRef<{area:string,center:[number,number],zoom:number}|undefined>(undefined)
 useEffect(()=>{
  let stop=false,cleanup=()=>{}
  import('leaflet').then(L=>{
   if(stop||!el.current)return
   const m=L.map(el.current,{scrollWheelZoom:false,attributionControl:false,zoomSnap:.25,preferCanvas:true})
   L.control.attribution({prefix:false}).addTo(m)
   const road=base==='ถนน'
   L.tileLayer(road?'https://tile.openstreetmap.org/{z}/{x}/{y}.png':'https://server.arcgisonline.com/ArcGIS/rest/services/'+(base==='ดาวเทียม'?'World_Imagery':'World_Topo_Map')+'/MapServer/tile/{z}/{y}/{x}',{attribution:'© OpenStreetMap contributors'+(road?'':' · Esri'),maxZoom:18}).addTo(m)
   // Keep the administrative outline independent of incident and village filters.
   const pane=m.createPane('tambon')
   pane.style.zIndex='410'
   pane.style.pointerEvents='none'
   const renderer=L.svg({pane:'tambon'})
   const outline=(color:string,weight:number)=>L.geoJSON(boundary as GeoJSON.FeatureCollection,{
    interactive:false,style:{renderer,fill:false,color,weight}
   }).addTo(m)
   outline('#ffffff',5)
   const district=outline('#0369a1',3).getBounds()
   const selected=L.latLngBounds([])
   const shown=forests?.filter(f=>visible(f,flags))||[]
   const title=village||'ตำบลบ่อหลวง'
   for(const f of shown)L.geoJSON(f.geom,{interactive:false,style:{color:colour(f),weight:2,dashArray:f.kind==='reference'?'6 5':undefined,fillOpacity:f.kind==='reference'?0:.18}}).addTo(m)
   function inspect(point:import('leaflet').LatLng,name?:string){
    const box=forestDetails(shown,point.lat,point.lng,title)
    if(!box.childElementCount){if(name)pick.current(name);return}
    if(name){
     const action=document.createElement('button')
     action.textContent='ดูข้อมูล'+name
     action.onclick=()=>pick.current(name)
     box.prepend(action)
    }
    L.popup({maxHeight:240}).setLatLng(point).setContent(box).openOn(m)
   }
   m.on('click',e=>inspect(e.latlng))
   for(const z of zones){
    const name=villageName(z),active=name===village
    const layer=L.geoJSON(z.feature as GeoJSON.Feature,{bubblingMouseEvents:false,style:{color:road?'#115e59':'#fee66b',weight:active?3:1.4,fillOpacity:active?.18:counts[name]?.24:.035,fillColor:counts[name]?'#ea580c':'#0d9488'}})
    if(active)selected.extend(layer.getBounds())
    if(flags.zone)layer.bindTooltip(name+' · ยืนยัน '+(counts[name]||0)+' เหตุ').on('click',e=>inspect(e.latlng,name)).addTo(m)
   }
   const bounds=selected.isValid()?selected:district
   const fit=()=>{if(bounds.isValid())m.fitBounds(bounds,{padding:[13,13],animate:false})}
   if(view.current?.area===village)m.setView(view.current.center,view.current.zoom)
   else fit()
   if(flags.burn)for(const c of burn){
    const i=c.index
    L.polygon([corner(i,0,0),corner(i,0,1),corner(i,1,1),corner(i,1,0)],{bubblingMouseEvents:false,weight:.5,color:'#a52647',fillOpacity:.55}).on('click',e=>{
     const box=forestDetails(shown,e.latlng.lat,e.latlng.lng,title)
     box.prepend(c.name+' · MODIS '+c.date+' · พื้นที่โดยประมาณ')
     L.popup({maxHeight:240}).setLatLng(e.latlng).setContent(box).openOn(m)
    }).addTo(m)
   }
   if(flags.hot)for(const p of hot){
    const label=document.createElement('div')
    label.textContent=p.satellite+' · '+new Date(p.at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+' · '+p.lat+', '+p.lng+' · รอตรวจภาคสนาม'
    if(forests)label.append(forestDetails(forests,p.lat,p.lng,title))
    L.circleMarker([p.lat,p.lng],{bubblingMouseEvents:false,color:'#942900',weight:1,fillColor:'#ffae21',fillOpacity:1,radius:5}).bindPopup(label,{maxHeight:240}).addTo(m)
   }
   for(const r of rows){
    if(r.state==='clear')continue
    const source=r.inputs.filter(i=>flags.citizen&&i.kind==='ประชาชน'||flags.patrol&&['ภารกิจ','ลาดตระเวน'].includes(i.kind))
    const color=confirmed(r.state)?'#b91c1c':'#315bbb'
    if(confirmed(r.state)&&r.shape)L.polygon(r.shape,{color,interactive:false}).addTo(m)
    if(confirmed(r.state))L.circleMarker([r.lat,r.lng],{bubblingMouseEvents:false,color,weight:3,radius:10}).bindTooltip(states[r.state]).on('click',()=>pick.current(r.keys[0])).addTo(m)
    for(const p of source)L.circleMarker([p.lat,p.lng],{bubblingMouseEvents:false,color:'#fff',fillColor:p.kind==='ประชาชน'?'#315bbb':'#007263',fillOpacity:1,weight:2,radius:7}).bindTooltip(p.kind+' · '+r.village+' · '+states[r.state]).on('click',()=>pick.current(r.keys[0])).addTo(m)
   }
   if(flags.air&&sky&&sky.dir!=null){
    const box=document.createElement('div')
    box.className='airBadge'
    box.textContent='ลม '+(sky.wind??'—')+' กม./ชม. · PM2.5 '+(sky.pm??'—')
    const arrow=document.createElement('b')
    arrow.textContent='↑'
    arrow.style.transform='rotate('+(sky.dir+180)+'deg)'
    box.prepend(arrow)
    L.marker([18.1633,98.3744],{icon:L.divIcon({className:'',html:box,iconSize:[176,36]})}).bindPopup('Open-Meteo · แบบจำลอง ณ จุดอ้างอิงตำบล ลูกศรชี้ทิศที่ลมพัดไป').addTo(m)
   }
   let size=m.getSize()
   const resize=new ResizeObserver(()=>{
    if(stop||!el.current?.clientWidth||!el.current.clientHeight)return
    m.invalidateSize({animate:false})
    const next=m.getSize()
    if(!next.equals(size))fit()
    size=next
   })
   resize.observe(el.current)
   function adjust(){m.invalidateSize({animate:false});fit()}
   window.addEventListener('beforeprint',adjust);window.addEventListener('afterprint',adjust)
   cleanup=()=>{const c=m.getCenter();view.current={area:village,center:[c.lat,c.lng],zoom:m.getZoom()};resize.disconnect();window.removeEventListener('beforeprint',adjust);window.removeEventListener('afterprint',adjust);m.remove()}
  })
  return ()=>{stop=true;cleanup()}
 },[village,rows,counts,hot,burn,flags,sky,base,forests,focus])
 return <div ref={el} className="scene" aria-label="แผนที่เฝ้าระวังตำบลบ่อหลวง"/>
}
