import {useEffect,useRef,useState} from 'react'
import {zones} from './analysis'
import boundary from '@/public/geojson/boluang.json'
import snapshot from './gaps.json'

const regions=snapshot.regions.map((r,i)=>({...r,id:i+1})).sort((a,b)=>b.points.length-a.points.length)
const points=regions.flatMap(r=>r.points)
const total=snapshot.months.reduce((a,b)=>a+b,0)
const rai=(v:number)=>v.toLocaleString('th-TH',{maximumFractionDigits:2})
const date=(ms:number)=>new Date(ms).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})
function Review(){
 const map=useRef<HTMLDivElement>(null)
 const [id,set]=useState(0)
 const chosen=regions.find(r=>r.id===id)
 useEffect(()=>{
  let closed=false,remove=()=>{}
  import('leaflet').then(L=>{
   if(closed||!map.current)return
   const m=L.map(map.current,{scrollWheelZoom:false,zoomSnap:.25}).setView([18.13,98.38],10)
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:18}).addTo(m)
   const outline=L.geoJSON(boundary as GeoJSON.FeatureCollection,{interactive:false,style:{weight:2,color:'#115e59',fill:false}}).addTo(m)
   for(const z of zones)L.geoJSON(z.feature as GeoJSON.Feature,{interactive:false,style:{color:'#465870',weight:1,dashArray:'4 4',fill:false}}).addTo(m)
   let bounds=outline.getBounds()
   for(const r of regions){
    const layer=L.geoJSON(r.geom as GeoJSON.Polygon,{style:{color:r.id===id?'#991b1b':'#bc5000',weight:2,fillColor:'#ffae20',fillOpacity:.65}}).addTo(m)
    layer.bindTooltip('ส่วน '+r.id+' · '+rai(r.rai)+' ไร่ · '+r.points.length+' จุดย้อนหลัง').on('click',()=>set(r.id))
    if(r.id===id)bounds=layer.getBounds()
   }
   for(const r of regions)for(const [lat,lng,time] of r.points){
    L.circleMarker([lat,lng],{radius:5,color:'#fff',weight:1,fillColor:'#5629b2',fillOpacity:1})
     .bindPopup('ย้อนหลัง · NOAA-20 · ส่วน '+r.id+'<br/>'+date(time)+' น.<br/>'+lat+', '+lng).addTo(m)
   }
   const fit=()=>{m.invalidateSize();m.fitBounds(bounds,{padding:[16,16],maxZoom:16,animate:false})}
   fit()
   const observer=new ResizeObserver(fit)
   observer.observe(map.current)
   remove=()=>{observer.disconnect();m.remove()}
  })
  return ()=>{closed=true;remove()}
 },[id])
 return <div className="gapGrid">
 <div><label>ขยายดูพื้นที่ <select aria-label="พื้นที่รอตรวจ" value={id} onChange={e=>set(Number(e.target.value))}>
 <option value={0}>ทั้งตำบล · 34 ส่วน</option>
 {regions.map(r=><option key={r.id} value={r.id}>ส่วน {r.id} · {r.points.length} จุด · {rai(r.rai)} ไร่</option>)}
 </select></label>
 <div ref={map} style={{height:'clamp(320px,52vh,560px)',position:'relative',zIndex:0}} aria-label="แผนที่ตรวจแนวเขตย้อนหลัง"/>
 <small>เขียว ขอบตำบล · เส้นประ เขตหมู่บ้าน · ส้ม พื้นที่รอตรวจ · ม่วง จุดย้อนหลัง</small></div>
 <div><h2>ผลตรวจทั้งตำบล · 1 ม.ค. 2567 – 15 ธ.ค. 2569</h2>
 <p>พื้นที่ตกหล่น 9,961.77 ไร่ (3.79%) · หมู่บ้านซ้อนกันในตำบล 0 ไร่</p>
 <p>พบ {points.length} จาก {total} จุด ({(100*points.length/total).toFixed(2)}%) ใน {regions.filter(r=>r.points.length).length} ส่วนที่ยังระบุหมู่บ้านไม่ได้</p>
 <table><thead><tr><th>ปี</th><th>ทั้งตำบล</th><th>รอตรวจ</th></tr></thead>
 <tbody>{[0,1,2].map(i=><tr key={i}><td>{2567+i}{i===2?'*':''}</td><td>{snapshot.months.slice(12*i,12*i+12).reduce((a,b)=>a+b,0)}</td><td>{points.filter(p=>new Date(p[2]+25200000).getUTCFullYear()===2024+i).length}</td></tr>)}</tbody></table>
 <small>* ถึงรอบดึงข้อมูล 15 ธ.ค. 2569 · NASA FIRMS VIIRS NOAA-20 (SP/NRT) ตอบกลับ 36 เดือน อาจมีข้อมูลล่าช้า นับพิกัดและเวลาไม่ซ้ำ หลายจุดอาจมาจากเหตุเดียวกัน</small>
 <p>32 ส่วนติดขอบตำบล ควรตรวจเทียบแนวเขตกับหน่วยงานก่อนระบุหมู่บ้าน เลขส่วนเป็นรหัสบนแผนที่นี้เท่านั้น</p>
 <details key={id} open={!!chosen}><summary>พิกัดย้อนหลัง {chosen?'ส่วน '+id:'ทั้ง 34 ส่วน'} ({(chosen?.points??points).length} จุด)</summary>
 <div style={{maxHeight:200,overflow:'auto'}}>{(chosen?[chosen]:regions).map(r=>r.points.map(([y,x,t])=><p key={[t,x,y].join()}>ส่วน {r.id} · {date(t)} · {y}, {x}</p>))}</div></details>
 </div></div>
}
export default function GapReview(){
 const [open,toggle]=useState(false)
 return <details className="gapReview print:hidden" onToggle={e=>toggle(e.currentTarget.open)}>
 <summary>ตรวจแนวเขต 13 หมู่บ้าน · จุดย้อนหลังในพื้นที่รอตรวจ {points.length} จุด (2567–2569)</summary>
 {open&&<Review/>}</details>
}
