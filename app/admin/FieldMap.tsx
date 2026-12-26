'use client'
import {useEffect,useRef,useState} from 'react'
import 'leaflet/dist/leaflet.css'

export default function FieldMap({lat,lng,title,level,active}:{lat:number;lng:number;title:string;level:number;active:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),box=useRef<HTMLDivElement>(null)
 const [open,setOpen]=useState(false),[message,msg]=useState(''),[gps,locate]=useState(0)
 const color=level>=4?'#dc2626':level===3?'#ea580c':'#047857'
 useEffect(()=>{
  if(!open)return
  let live=true,dispose=()=>{}
  void import('leaflet').then(L=>{
   if(!box.current||!live)return
   const dest=L.latLng(lat,lng)
   const map=L.map(box.current).setView(dest,16)
   dispose=()=>{map.remove()}
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).on('tileerror',()=>{if(live)msg('โหลดแผนที่บางส่วนไม่ได้')}).addTo(map)
   L.circleMarker(dest,{color:'white',weight:3,fillColor:color,fillOpacity:1,radius:12}).addTo(map).bindTooltip('จุดรับแจ้ง',{permanent:true,direction:'top',offset:[0,-12]})
   if(!gps)return
   if(!navigator.geolocation){msg('อุปกรณ์ไม่รองรับ GPS');return}
   navigator.geolocation.getCurrentPosition(({coords:c})=>{
    if(!live)return
    const here=L.latLng(c.latitude,c.longitude),d=here.distanceTo(dest)
    L.circleMarker(here,{color:'#1d4ed8',radius:8,fillOpacity:1}).addTo(map).bindTooltip('ตำแหน่งของคุณ',{permanent:true,direction:'bottom'})
    map.fitBounds(L.latLngBounds(here,dest),{padding:[45,45],maxZoom:17})
    msg('ระยะทางเส้นตรงประมาณ '+(d<1000?Math.round(d)+' เมตร':(d/1000).toFixed(2)+' กม.')+' · GPS ±'+Math.round(c.accuracy)+' ม.')
   },()=>{if(live)msg('อ่านตำแหน่งไม่ได้ โปรดตรวจสิทธิ์ GPS')},{enableHighAccuracy:true,timeout:10000})
  }).catch(()=>{if(live)msg('เปิดแผนที่ไม่ได้')})
  return ()=>{live=false;dispose()}
 },[open,gps,lat,lng,color])
 if(!(lat>=17.9&&lat<=18.4&&lng>=98.1&&lng<=98.6))return <p>ตรวจสอบพิกัดก่อนนำทาง</p>
 const nav=active&&<a className="block rounded-xl bg-teal-700 px-4 py-3 text-center font-bold text-white" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?api=1&destination='+lat+','+lng+'&travelmode=driving'}>นำทางด้วย Google Maps ↗</a>
 return <section className="grid content-center gap-2 text-base">
 <button className="rounded-xl border border-sky-500 bg-sky-950 px-4 py-3 font-bold text-sky-100" onClick={()=>{locate(0);msg('');dialog.current?.showModal();setOpen(true)}}>ดูแผนที่จุดเกิดเหตุ</button>{nav}
 <dialog ref={dialog} onClose={()=>setOpen(false)} className="m-auto max-h-[94dvh] w-[min(94vw,640px)] rounded-2xl bg-white p-4 text-slate-900 backdrop:bg-black/70">
 <div className="flex items-start justify-between gap-2"><strong className="text-lg">{title}</strong><button className="rounded-lg bg-slate-100 px-4 py-3" onClick={()=>dialog.current?.close()}>ปิด</button></div>
 <p className="my-2 font-semibold" style={{color}}>ระดับ {level||'–'} · พิกัดที่รับแจ้ง {lat}, {lng}</p>
 <div ref={box} className="isolate h-[42dvh] rounded-xl bg-slate-100"/>
 <p role="status" className="my-2">{message}</p>
 <button className="mb-2 w-full rounded-xl border border-slate-300 py-3 font-bold" onClick={()=>{msg('กำลังอ่านตำแหน่ง…');locate(n=>n+1)}}>ตำแหน่งของฉันและระยะทาง</button>{nav}
 </dialog></section>
}