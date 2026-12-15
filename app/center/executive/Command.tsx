'use client'
import {useEffect,useMemo,useRef,useState} from 'react'
import type {PanelProps} from '../../executive/FireBrief'
import {day,prior,states} from '@/lib/fire/model'
import {villageName} from '@/lib/gis/patrol-location'
import {burn,edgeKm,repeated,distance,nameAt,uniqueSpots,zones} from './analysis'
import {useFeed} from './feed'
import PrintMap from './PrintMap'
import Scene,{layers,type Flags} from './Scene'
import settlements from './settlements.json'

function pref(key:string){try{return sessionStorage.getItem(key)}catch{return null}}
const fmt=(d:string)=>new Date(d).toLocaleDateString('th-TH',{timeZone:'Asia/Bangkok'})
const num=(x:number|null)=>x===null?'ไม่มีข้อมูล':x.toLocaleString('th-TH')
const defaults:Flags={hot:true,zone:true,burn:false,park:false,reserve:false,patrol:true,citizen:true,air:false}
const parts=['สภาพอากาศล่าสุด','รอยเผาไหม้','หมู่บ้านเฝ้าระวัง','ภารกิจและหลักฐาน']
const disabled='ต้องเข้าสู่ระบบเจ้าหน้าที่'
export default function Command({data,village,select,dates,comparison}:PanelProps){
 const {now:n,last:p}=data,{from,to}=n
 const [advanced,A]=useState(()=>pref('execMode')==='1'),[large,L]=useState(false),[base,B]=useState(()=>pref('execBase')||'ถนน'),[flags,F]=useState<Flags>(()=>{try{return {...defaults,...JSON.parse(pref('execFlags')||'{}'),reserve:false}}catch{return defaults}})
 useEffect(()=>{try{sessionStorage.setItem('execFlags',JSON.stringify(flags));sessionStorage.setItem('execMode',advanced?'1':'0');sessionStorage.setItem('execBase',base)}catch{}},[flags,advanced,base])
 const [reserve,G]=useState<GeoJSON.FeatureCollection>(),[msg,M]=useState(''),[copy,C]=useState('')
 const [print,P]=useState(false),[include,I]=useState(parts)
 const {sky,error,archive}=useFeed(from,to)
 const isToday=from===day()&&to===day()
 const obs=useMemo(()=>uniqueSpots(isToday?sky?.points||[]:archive.points,from,to).map(h=>({...h,name:nameAt(h)})),[isToday,sky,archive,from,to])
 const spots=useMemo(()=>obs.filter(h=>!village||h.name===village),[obs,village])
 const scar=useMemo(()=>burn(from,to,village),[from,to,village])
 const old=useMemo(()=>burn(prior(from),prior(to),village),[from,to,village])
 const counts=useMemo(()=>Object.fromEntries(data.villages.map(v=>[v.name,v.fires])),[data])
 const flagsLive=useMemo(()=>({...flags,air:!!sky&&flags.air,burn:flags.burn&&(!print||include.includes(parts[1])),patrol:data.staff&&flags.patrol,citizen:data.staff&&flags.citizen}),[flags,sky,print,include,data.staff])
 const unassigned=scar.unique.filter(c=>c.name.startsWith('รอ')).length
 const unmapped=spots.filter(c=>c.name.startsWith('รอ')).length
 const status=isToday?(sky?.ready?sky.source:error||sky?'แหล่งข้อมูลไม่พร้อม':'กำลังโหลด'):'NOAA-20 · '+archive.loaded+'/'+archive.want+' เดือน'+(!archive.done?' กำลังโหลด':archive.loaded!==archive.want?' ข้อมูลไม่ครบ':'')
 const ready=isToday?sky?.ready:archive.loaded>0
 const risk=useMemo(()=>zones.map(z=>{
  const name=villageName(z)
  const v=data.villages.find(i=>i.name===name)!
  const point=settlements.find(h=>h.moo===Number(z.feature.properties.moo))
  const near=Math.min(...obs.map(h=>point?distance(h,point):edgeKm(h,z.feature.geometry)))
  const repeat=repeated(name,to)
  const local=obs.filter(h=>h.name===name).length
  const unclosed=data.rows.concat(data.backlog).filter(r=>r.village===name&&r.inputs.some(i=>i.active)).length
  const downwind=point&&sky?.dir!=null&&sky.wind&&to===day()&&obs.some(h=>{
 const bearing=Math.atan2((point.lng-h.lng)*Math.cos(h.lat*Math.PI/180),point.lat-h.lat)*180/Math.PI
 return day(h.at)===day()&&distance(h,point)<=3&&Math.abs((bearing-sky.dir!+720)%360-180)<=45
 })
 const level=v.active?4:near<=1?3:local||near<=3?2:v.pending||unclosed?1:0
  return {name,level,downwind,near,point,local,pending:v.pending,active:v.active,fires:v.fires,unclosed,repeat}
 }).filter(v=>!village||v.name===village).sort((a,b)=>b.level-a.level||Number(!!b.downwind)-Number(!!a.downwind)||b.local-a.local||b.pending-a.pending||b.fires-a.fires||b.repeat-a.repeat),[data,obs,to,village,sky])
 const wind=sky?.dir==null?'—':Math.round(sky.dir)+'° → '+Math.round((sky.dir+180)%360)+'°'
 const weather='PM2.5 '+(sky?.pm??'—')+' µg/m³ · '+(sky?.temp??'—')+' °C · ลม '+(sky?.wind??'—')+' กม./ชม. '+wind
 const range=fmt(from)+' – '+fmt(to)
 const burnLine='MODIS '+num(scar.area)+(scar.area===null?'':' ไร่โดยประมาณ')+' · '+scar.coverage
 const title=village||'ตำบลบ่อหลวง'
 const text=['ศูนย์บัญชาการเหตุการณ์ไฟป่า เทศบาลตำบลบ่อหลวง',title+' · '+range,
 'ยืนยัน '+n.fires+' เหตุ · กำลังควบคุม '+n.active+' · รอตรวจ '+n.pending+' รายการ',
 'พื้นที่รับรอง '+(n.rai===null?'ยังไม่มียอด':n.rai+' ไร่')+' · หลักฐานครบ '+n.complete+'/'+n.fires+' เหตุ',
 'จุดความร้อน '+(ready?spots.length:'—')+' · '+status,
 include.includes(parts[1])?burnLine:'',include.includes(parts[0])?weather+' (แบบจำลองล่าสุด)':'',
 include.includes(parts[2])?risk.filter(v=>v.level).map(v=>v.name+' '+v.active+' เหตุกำลังควบคุม · รอตรวจ '+v.pending).join('\n'):'',
 comparison,'ข้อมูลเบื้องต้น · เวลาไทย '+new Date(data.at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})].filter(Boolean).join('\n')
 const box=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  function esc(e:KeyboardEvent){if(e.key==='Escape'){L(false);P(false)}}
  window.addEventListener('keydown',esc)
  return ()=>window.removeEventListener('keydown',esc)
 },[])
 async function load(file:File){
  try{
   if(file.size>5000000)throw Error()
   const g=JSON.parse(await file.text())
   if(g.type!=='FeatureCollection'||!g.features?.length||!g.features.every((f:GeoJSON.Feature)=>f.type==='Feature'&&['Polygon','MultiPolygon'].includes(f.geometry?.type)))throw Error()
   const test=(x:unknown):boolean=>Array.isArray(x)&&x.length>0&&(typeof x[0]==='number'?x.length>=2&&x[0]>96&&x[0]<107&&typeof x[1]==='number'&&x[1]>5&&x[1]<22:x.every(test))
   if(!g.features.every((f:{geometry:{coordinates:unknown}})=>test(f.geometry.coordinates)))throw Error()
   G(g);F({...flags,reserve:true});M('ไฟล์ในเครื่อง · ยังไม่รับรอง')
  }catch{M('ต้องเป็น GeoJSON Polygon พิกัด WGS84 ประเทศไทย ไม่เกิน 5 MB')}
 }
 function report(){L(false);P(true);C('');requestAnimationFrame(()=>box.current?.scrollIntoView())}
 return <div ref={box} className={'workspace'+(print?' proof':'')+(large?' large':'')}>
 <div className="tools print:hidden">
 <button aria-pressed={!advanced} onClick={()=>A(false)}>ผู้บริหาร</button><button aria-pressed={advanced} onClick={()=>A(true)}>วิเคราะห์</button>
 <select value={base} aria-label="แผนที่พื้นหลัง" onChange={e=>B(e.target.value)}>{['ถนน','ภูมิประเทศ','ดาวเทียม'].map(b=><option key={b}>{b}</option>)}</select>
 {village&&<button onClick={()=>select('')}>กลับทั้งตำบล</button>}
 <button onClick={()=>{P(false);L(!large)}}>{large?'ย่อแผนที่':'เต็มจอ'}</button>
 <button id="make-report" onClick={report}>รายงานหน้าเดียว</button>
 {advanced&&[2024,2025,2026].map(y=><button key={y} onClick={()=>{dates(y+'-01-01',y+'-05-31')}}>ฤดูไฟ {y+543}</button>)}
 </div>
 {print&&<div className="tools print:hidden">{parts.map(s=><label key={s}><input type="checkbox" checked={include.includes(s)} onChange={()=>I(include.includes(s)?include.filter(i=>i!==s):[...include,s])}/> {s}</label>)}
 <button onClick={()=>window.print()}>พิมพ์ / บันทึก PDF</button>
 <button onClick={async()=>{try{await navigator.clipboard.writeText(text);C('คัดลอกแล้ว')}catch{C('เลือกข้อความด้านล่างเพื่อคัดลอก')}}}>คัดลอกสรุปสำหรับ LINE</button><button onClick={()=>P(false)}>ปิดตัวอย่าง</button>
 {copy&&<span>{copy}</span>}{copy.startsWith('เลือก')&&<textarea readOnly value={text} onFocus={e=>e.target.select()}/>}</div>}
 <div className="sheet">
 <div className="letter"><div className="seal"/><div><b>เทศบาลตำบลบ่อหลวง · สรุปสถานการณ์ไฟป่าและหมอกควัน</b><br/>{title} · {range} · จัดทำ {new Date(data.at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})} น.</div></div>
 <div className="mapgrid"><div>
 <PrintMap village={village} counts={counts} hot={spots} burn={scar.unique} flags={flagsLive} rows={data.rows} reserve={reserve}/>
 <Scene village={village} select={select} rows={data.rows} counts={counts} hot={spots} burn={scar.unique} flags={flagsLive} sky={sky} base={base} reserve={reserve} focus={String(large)+String(print)}/>
 <small className="legend">เลขบนฉบับพิมพ์ = หมู่ที่　ส้ม • จุดดาวเทียม　แดง • เหตุยืนยัน　{flagsLive.burn&&'แดงเข้ม ▦ รอยเผาไหม้　'}{flags.park&&'เขียว • อุทยาน　'}{flags.reserve&&'ม่วง • ป่าสงวน　'}{data.staff?'น้ำเงิน • ประชาชน　เขียวเข้ม • ทีมปฏิบัติ':'สาธารณะ · สรุปเหตุระดับหมู่บ้าน'}</small>
 </div>
 <aside>
 {advanced&&!print&&<div className="layerlist print:hidden">{(Object.keys(layers) as (keyof Flags)[]).map(k=>{
 const locked=!data.staff&&(k==='citizen'||k==='patrol')
 return <label key={k} title={locked?disabled:layers[k]}><input type="checkbox" checked={flagsLive[k]} disabled={locked||k==='reserve'&&!reserve} onChange={()=>F({...flags,[k]:!flags[k]})}/> {layers[k]}{locked?' · เจ้าหน้าที่':''}</label>})}
 <details><summary>เปิดแนวป่าสงวนจาก GeoJSON</summary><input type="file" accept=".json,.geojson" onChange={e=>{if(e.target.files?.[0])load(e.target.files[0])}}/><small>{msg||'ใช้ไฟล์หน่วยงานในเครื่อง ข้อมูลไม่ถูกส่งออก'}</small></details></div>}
 <h2>ภาพรวม · {title}</h2>
 <p>ยืนยัน <b>{n.fires} เหตุ</b> · กำลังควบคุม {n.active} · รอตรวจ {n.pending}</p>
 <p>เสียหายรับรอง <b>{n.rai===null?'ยังไม่มียอด':n.rai+' ไร่'}</b> · ยังไม่ประเมิน {n.unknown} เหตุ</p>
 <p>ดาวเทียม <b>{ready?spots.length+' จุด':'—'}</b> · {status}{unmapped>0&&<small> · รอตรวจเขตหมู่บ้าน {unmapped} จุด</small>}</p>
 {(!print||include.includes(parts[1]))&&<p>รอยเผาไหม้ {burnLine}<br/><small>{unassigned>0&&<>รอตรวจเขตหมู่บ้าน {unassigned} ช่องกริด · </>}ปีก่อน {num(old.area)} {old.area!==null&&'ไร่'} · {old.coverage} · แยกจากยอดรับรอง</small></p>}
 {(!print||include.includes(parts[0]))&&<p><b>แบบจำลองล่าสุด ณ ตำบล</b><br/>{error?'โหลดไม่ได้':weather}<br/><small>ลมจาก → ไป · {sky?.time?.replace('T',' ')} · ฝุ่น {sky?.airTime?.replace('T',' ')}</small></p>}
 <h2>เทียบช่วงเดียวกันปีก่อน</h2>
 <p>{fmt(p.from)} – {fmt(p.to)} · {p.fires} เหตุ · {p.rai??'—'} ไร่<br/>{comparison}</p>
 {(!print||include.includes(parts[3]))&&<p>มีทีม {n.assigned}/{n.fires} เหตุ · หลักฐานครบ {n.complete}/{n.fires} เหตุ · ค้างเดิม {data.carry} รายการ</p>}
 </aside></div>
 {(!print||include.includes(parts[2]))&&<div className="risk"><h2>ลำดับเฝ้าระวัง · {title}</h2>
 <div className="risklist">{risk.map(v=><button key={v.name} onClick={()=>select(v.name)} data-level={v.level}>
 <strong>{v.name}</strong> · {['ยังไม่มีรายการที่เข้าเกณฑ์','ติดตามรายงาน','ตรวจจุดความร้อน','ในระยะ ≤ 1 กม.','กำลังควบคุมไฟ'][v.level]}<br/>
 {v.fires} เหตุ · รอตรวจ {v.pending} · ดาวเทียม {ready?v.local:'—'} · {!ready||!isFinite(v.near)?'ระยะ —':(v.point?'จุดอ้างอิง ':'เขต ')+(v.near<=1?'≤ 1 กม.':v.near<=3?'1–3 กม.':'> 3 กม.')}
 {advanced&&!print&&<><br/>{v.downwind?'ตามลม · ':''}{v.point?.n||'วัดจากพื้นที่หมู่บ้าน'} · รอยซ้ำ {v.repeat} ช่องกริด</>}{data.staff&&' · ภารกิจค้าง '+v.unclosed}</button>)}</div></div>}
 <div className="sources">แหล่งข้อมูล · ทะเบียนเทศบาล · FIRMS / GISTDA เฉพาะในเขต · MODIS MCD64A1 V061 / ORNL DAAC ม.ค. 2567–ก.ย. 2569 พิกเซลประมาณ 500 ม. นับพื้นที่ไม่ซ้ำตามจุดกลาง · Open-Meteo / CAMS · © OpenStreetMap contributors (ODbL) แนวอุทยานอ้างอิง · ระยะโดยประมาณจากจุดอ้างอิง GIS เทศบาลหรือเขตหมู่บ้าน · ข้อมูลเบื้องต้น</div>
 </div>
 {advanced&&!print&&<div className="box print:hidden"><h2>รอยเผาไหม้เทียบฤดูไฟ ม.ค.–พ.ค. · {title}</h2>
 {[2024,2025,2026].map(year=>{
 const total=burn(year+'-01-01',year+'-05-31',village)
 return <p key={year}>{year+543} · {num(total.area)} ไร่โดยประมาณ · {total.coverage}</p>
 })}
 <small>นับกริดที่ตรวจพบซ้ำตั้งแต่ 2 ปีขึ้นไป ตั้งแต่ ม.ค. 2567 ถึงวันสิ้นสุดที่เลือก ภายในช่วงที่มีข้อมูล · ไม่ใช้ตัดสินความเสียหายรายแปลง</small></div>}
 {advanced&&!print&&<details className="box print:hidden"><summary>วิธีอ่านข้อมูลและความครบถ้วน</summary>
 <p>เรียงตามเหตุที่กำลังควบคุม จุดดาวเทียมในระยะ 1 และ 3 กม. จากจุดอ้างอิงชุมชน หรือพื้นที่หมู่บ้านเมื่อไม่มีจุดที่ยืนยัน (จุดในเขตมีระยะ 0) และรายงานที่รอตรวจตามลำดับ ใช้คัดกรองเพื่อสอบทานเท่านั้น จุดนอกเขตอยู่ในข้อมูลเปิด · พื้นที่หรือจุดที่ระบุหมู่บ้านไม่ได้จะรวมเฉพาะยอดตำบล</p>
 <p>วันนี้ใช้แหล่งเดียวกับแผนที่หลัก ช่วงย้อนหลังใช้ NOAA-20 ตัวเดียว แยกจำนวนจุดจากจำนวนเหตุ ภาพรอยเผาไหม้อาจตรวจไม่พบไฟขนาดเล็กหรือช่วงที่เมฆบัง ช่องว่างข้อมูลไม่ถือว่าไม่มีไฟ</p>
 <a href="https://modis.ornl.gov/rst/api/v1/MCD64A1/bands">NASA ORNL DAAC</a> · <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></details>}
 {data.staff&&<div className="box print:hidden"><h2>ติดตามทีมและหลักฐาน</h2>{data.rows.concat(data.backlog).filter(r=>r.state!=='clear').map(r=><button key={r.keys[0]} onClick={()=>select(r.keys[0])}>{r.village} · {states[r.state]} · {r.team||'ยังไม่ระบุทีม'} · {6-r.missing.length}/6</button>)}</div>}
 </div>
}
