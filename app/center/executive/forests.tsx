import {useEffect,useState} from 'react'
import {containsPoint} from '@/lib/gis/area-context'
import type {Flags} from './Scene'

export type Forest={
 kind:'park'|'reserve'|'reference',code:string,name:string,agency:string,declared:number|null,
 source:string,url:string,retrieved:string,rai:number,geom:GeoJSON.Polygon|GeoJSON.MultiPolygon
}
type Area={moo:number,zone_name:string,rai:number,park:number,reserve:number,reference:number,overlap:number}
type Result={areas:Area[],features:Forest[]}
const format=(n:number)=>Number(n).toLocaleString('th-TH',{maximumFractionDigits:2})
export const visible=(f:Forest,flags:Flags)=>f.kind==='reserve'?flags.reserve:flags.park
export const colour=(f:Forest)=>f.kind==='reserve'?'#793ba5':'#197337'
function description(f:Forest,title:string){
 return [f.name+(f.kind==='reference'?' · แนวอ้างอิงเท่านั้น':''),f.agency,
 title+' ประมาณ '+format(f.rai)+' ไร่',f.declared==null?'รอตรวจสอบแนวประกาศ':'ทั้งผืนตามต้นทาง '+format(f.declared)+' ไร่']
}
export function forestDetails(features:Forest[],lat:number,lng:number,title:string){
 const box=document.createElement('div')
 for(const f of features){
  if(!containsPoint([lng,lat],f.geom))continue
  const item=document.createElement('div')
  description(f,title).forEach((s,i)=>{
   const line=document.createElement(i?'div':'strong')
   line.textContent=s
   item.append(line)
  })
  const link=document.createElement('a')
  link.href=f.url
  link.target='_blank'
  link.rel='noopener noreferrer'
  link.textContent=f.source+' · '+f.retrieved
  item.append(link)
  box.append(item)
 }
 if(box.childElementCount)box.append('แนวโดยประมาณ · ใช้เพื่อวางแผน')
 return box
}
export function useForests(village:string){
 const moo=Number(village.split(' หมู่ ')[1]||0)
 const [response,set]=useState<{moo:number,data?:Result}>()
 const [attempt,retry]=useState(0)
 useEffect(()=>{
  const c=new AbortController()
  fetch('/api/executive/forests?moo='+moo,{signal:c.signal})
   .then(async r=>{if(!r.ok)throw Error();return await r.json() as Result})
   .then(data=>{if(!c.signal.aborted)set({moo,data})})
   .catch(()=>{if(!c.signal.aborted)set({moo})})
  return ()=>c.abort()
 },[moo,attempt])
 return {moo,data:response?.moo===moo?response.data:undefined,pending:response?.moo!==moo,
  reload:()=>{set(undefined);retry(n=>n+1)}}
}
export function ForestPanel({state,select}:{state:ReturnType<typeof useForests>,select:(key:string)=>void}){
 const {moo,data,pending,reload}=state
 if(!data)return <p role="status">{pending?'กำลังโหลดแนวป่า…':<>โหลดแนวป่าไม่ได้ <button onClick={reload}>ลองอีกครั้ง</button></>}</p>
 const a=data.areas[moo]
 return <section className="forestInfo">
 <h2>แนวป่า · {a.zone_name}</h2>
 <p>ป่าสงวน {format(a.reserve)} ไร่ · อุทยานตามประกาศ {format(a.park)} ไร่<br/>ซ้อนกัน {format(a.overlap)} ไร่ ห้ามบวกยอดตรง ๆ</p>
 <div className="print:hidden">
 <small>แตะแนวป่าบนแผนที่เพื่อดูรายละเอียด · พื้นที่ GIS โดยประมาณ แยกจากยอดเสียหาย</small>
 <details><summary>รายชื่อป่าและแหล่งข้อมูล ({data.features.length})</summary>
 {data.features.map(f=><p key={f.code}><b>{description(f,a.zone_name)[0]}</b><br/>{description(f,a.zone_name).slice(1).join(' · ')}<br/>
 <a href={f.url} target="_blank" rel="noreferrer">{f.source}</a> · นำเข้า {f.retrieved}</p>)}</details>
 <details><summary>พื้นที่ป่า 13 หมู่บ้าน (ไร่)</summary>
 <small>แม่โถใช้แนวอ้างอิง OSM แยกจากยอดอุทยานตามประกาศ · พื้นที่รอตรวจ {format(data.areas[14].rai)} ไร่ยังจัดเข้าหมู่บ้านไม่ได้</small>
 <div style={{overflowX:'auto'}}><table><thead><tr>{['พื้นที่','ป่าสงวน','อุทยาน','ซ้อนกัน','แม่โถ (อ้างอิง)'].map(s=><th key={s}>{s}</th>)}</tr></thead>
 <tbody>{data.areas.map(r=><tr key={r.moo} aria-current={r.moo===moo}>
 <td>{r.moo===14?r.zone_name:<button onClick={()=>select(r.moo?r.zone_name+' หมู่ '+r.moo:'')}>{r.moo||''} {r.zone_name}</button>}</td>
 {[r.reserve,r.park,r.overlap,r.reference].map((n,i)=><td key={i}>{format(n)}</td>)}</tr>)}</tbody></table></div></details>
 </div></section>
}
