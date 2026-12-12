'use client'
import {useEffect,useState,useRef} from 'react'
import './patrol.css'
import {assessment} from '@/lib/hotspot/boundary'
import Readiness,{jumpTo} from './Readiness'
import LocationPanel,{villages} from './LocationPanel'
import {targetOf,locate,utm,villageName,type Target} from '@/lib/gis/patrol-location'
import Link from 'next/link'
import Swal from 'sweetalert2'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import {groups,fields,type Patrol} from '@/lib/staff/patrol'

const api=async(method='GET',body?:BodyInit,query='')=>{
 const session=(await getBrowserSupabaseClient()?.auth.getSession())?.data.session
 if(!session)throw Error('กรุณาเข้าสู่ระบบเจ้าหน้าที่')
 const r=await fetch('/api/staff/patrol'+query,{method,body,headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'})
 const data=await r.json()
 if(!r.ok)throw Error(data.error||'ทำรายการไม่ได้')
 return data
}
const loadReports=async()=> (await api('GET',undefined,'?mode=targets')).targets
const notice=(e:unknown)=>Swal.fire({icon:'error',title:'ตรวจสอบรายการ',text:e instanceof Error?e.message:'กรุณาลองอีกครั้ง'})
const btn='inline-flex min-h-11 items-center justify-center rounded-xl border border-teal-700 px-4 py-2 font-semibold text-teal-900 hover:bg-teal-50 disabled:opacity-60'
const now=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,16)
async function compose(files:File[]){
 const canvas=document.createElement('canvas')
 const ctx=canvas.getContext('2d')
 if(!ctx)throw Error('อุปกรณ์นี้ไม่รองรับการรวมภาพ')
 for(const [i,file] of files.entries()){
  const img=await createImageBitmap(file)
  try{
   if(!i){
    const ratio=Math.min(1,1440/Math.max(img.width,img.height))
    canvas.width=files.length===1?Math.round(img.width*ratio):1440
    canvas.height=files.length===1?Math.round(img.height*ratio):1440
    ctx.fillStyle='#f1f5f9'
    ctx.fillRect(0,0,canvas.width,canvas.height)
   }
   const n=files.length
   const top=n===2?716:n===3?880:984
   const width=i?(1440-8*(n-2))/(n-1):canvas.width
   const height=n===1?canvas.height:i?1440-top-8:top
   const left=i?(i-1)*(width+8):0
   const y=i?top+8:0
   const scale=Math.min(width/img.width,height/img.height)
   const w=img.width*scale,h=img.height*scale
   ctx.drawImage(img,left+(width-w)/2,y+(height-h)/2,w,h)
  }finally{img.close()}
 }
 return new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('ย่อภาพไม่ได้')),'image/jpeg',0.88))
}
export default function PatrolPage(){
 const [list,setList]=useState<Patrol[]>([]),[role,setRole]=useState(''),[msg,setMsg]=useState('กำลังตรวจสอบสิทธิ์…')
 const [offset,setOffset]=useState(0),[count,setCount]=useState(0),[busy,setBusy]=useState(false)
 const [lat,setLat]=useState(''),[lng,setLng]=useState(''),[time,setTime]=useState('')
 async function load(n:number){
  try{const d=await api('GET',undefined,'?offset='+n);setList(d.data);setRole(d.role);setCount(d.count);setOffset(n);setMsg('')}
  catch(e){setRole('');setList([]);setMsg(e instanceof Error?e.message:'โหลดข้อมูลไม่ได้')}
 }
 useEffect(()=>{
  setTime(now());void load(0)
  const sub=getBrowserSupabaseClient()?.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){setList([]);setRole('');setSelected(null);setResult('');setObstacles('');setPhotos([]);setPrevious([]);submission.current='';setMsg('กรุณาเข้าสู่ระบบเจ้าหน้าที่');Swal.close()}})
  return ()=>sub?.data.subscription.unsubscribe()
 },[])
 useEffect(()=>{
  if(!role)return
  let timer:number
  const reset=()=>{clearTimeout(timer);timer=window.setTimeout(()=>{void getBrowserSupabaseClient()?.auth.signOut().finally(()=>window.location.replace('/patrol'))},1800000)}
  const events=['pointerdown','keydown','scroll']
  reset();events.forEach(k=>window.addEventListener(k,reset))
  return ()=>{clearTimeout(timer);events.forEach(k=>window.removeEventListener(k,reset))}
 },[role])
 const submission=useRef('')
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null)
 const [result,setResult]=useState(''),[obstacles,setObstacles]=useState('')
 const [attempted,setAttempted]=useState(false)
 const [submitting,setSubmitting]=useState(false)
 const sending=useRef(false)
 function addFiles(input:HTMLInputElement){
  const added=Array.from(input.files??[])
  input.value=''
  if(!added.length)return
  if(added.some(f=>!/^image\/(jpeg|png|webp)$/i.test(f.type)||!f.size||f.size>10*1024*1024)){
   void notice(Error('ใช้ภาพ JPG, PNG หรือ WebP ไม่เกิน 10 MB ต่อภาพ'));return
  }
  choose([...photos,...added])
 }
 const [photos,setPhotos]=useState<File[]>([])
 const [previous,setPrevious]=useState<File[]>([])
 const [preview,setPreview]=useState<{blob:Blob,url:string}|null>(null)
 useEffect(()=>{
  let cancelled=false,url=''
  setPreview(null)
  if(photos.length)void compose(photos).then(blob=>{
   if(cancelled)return
   url=URL.createObjectURL(blob)
   setPreview({blob,url})
  }).catch(()=>{if(!cancelled){setPhotos(previous);setPrevious([]);void notice(Error('อ่านภาพไม่ได้ กรุณาใช้ JPG, PNG หรือ WebP'))}})
  return ()=>{cancelled=true;if(url)URL.revokeObjectURL(url)}
 },[photos])
 function choose(next:File[]){
  if(next.length>5){void notice(Error('แนบได้สูงสุด 5 ภาพ กรุณาเลือกใหม่'));return}
  setPrevious(photos);setPreview(null);setPhotos(next)
 }
 async function feedback(d:{fire:string;village:string},id:string){
  const ok=d.fire==='รับแล้ว'&&d.village==='รับแล้ว'
  await Swal.fire({title:ok?'บันทึกแล้ว · LINE รับครบ 2 กลุ่ม':'บันทึกแล้ว · ตรวจสถานะ LINE',icon:ok?'success':'warning',text:'เลขภารกิจ '+id.slice(0,12).toUpperCase()+'\n'+groups.fire+' — '+d.fire+'\n'+groups.village+' — '+d.village,customClass:{htmlContainer:'whitespace-pre-line'},confirmButtonText:'ปิด'})
 }
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(busy||sending.current)return
  if(!preview){jumpTo('camera');return}
  const form=e.currentTarget, data=new FormData(form)
  for(const name of ['leader','area','tambon','district','province','region','result','obstacles']){
   if(!String(data.get(name)??'').trim()){jumpTo(name);return}
  }
  sending.current=true
  setSubmitting(true);setBusy(true)
  try{
   submission.current ||= crypto.randomUUID()
   data.set('submission',submission.current)
   data.set('photo',preview.blob,'patrol.jpg')
   data.set('share_photo','yes')
   const d=await api('POST',data)
   const savedId=submission.current
   submission.current=''
   setPrevious([]);setResult('');setObstacles('');setAttempted(false)
   form.reset();setMode("ลาดตระเวน");setSelected(null);setVersion(n=>n+1);setPhotos([]);setLat('');setLng('');setTime(now());await load(0)
   await feedback(d,savedId)
   window.scrollTo({top:0})
  }catch(e){await notice(e)}finally{sending.current=false;setBusy(false);setSubmitting(false)}
 }
 async function retry(p:Patrol){
  if(!(await Swal.fire({title:'ลองส่งเฉพาะกลุ่มที่ค้าง?',text:'ตรวจประวัติใน LINE ก่อนเพื่อป้องกันข้อความซ้ำ',showCancelButton:true,confirmButtonText:'ลองส่งอีกครั้ง',cancelButtonText:'ยกเลิก'})).isConfirmed)return
  setBusy(true)
  try{const d=await api('PATCH',JSON.stringify({id:p.id}));await load(offset);await feedback(d,p.id)}
  catch(e){await notice(e)}finally{setBusy(false)}
 }
 const [adminLink,setAdminLink]=useState('/admin')
 useEffect(()=>{const id=new URLSearchParams(location.search).get('mapPoint');if(id&&/^[a-f0-9-]{36}$/.test(id))setAdminLink('/admin?mapPoint='+id)},[])
 const [mode,setMode]=useState('ลาดตระเวน')
 useEffect(()=>{if(new URLSearchParams(location.search).has("hotspot"))setMode("ดาวเทียม")},[])
 const [selected,setSelected]=useState<Target|null>(null)
 const [version,setVersion]=useState(0)
 function pick(t:Target){
  const lat=t.lat.toFixed(6),lng=t.lng.toFixed(6)
  setLat(lat);setLng(lng);setSelected({...t,lat:Number(lat),lng:Number(lng)});setVersion(n=>n+1)
 }
 function manual(a:string,b:string){
  setLat(a);setLng(b);setVersion(n=>n+1)
  setSelected(a&&b&&Math.abs(Number(a))<=90&&Math.abs(Number(b))<=180?{lat:Number(a),lng:Number(b),source:mode,label:'กรอกพิกัด'}:null)
 }
 useEffect(()=>{
  if(!role||role==='viewer')return
  try{
   const pending=JSON.parse(sessionStorage.getItem('map-patrol')||'null')
   const query=new URLSearchParams(location.search)
   if(!pending||pending.expires<Date.now()||query.has('hotspot')||query.get('mapPoint')!==pending.id)return
   const t=targetOf(pending.point,true)
   if(!t)return
   if(!assessment(t.lat,t.lng).inside)t.extra={...t.extra,tambon:pending.tambon,district:pending.district,province:pending.province,region:pending.province==='เชียงใหม่'?'ภาคเหนือ':''}
   setMode('ดาวเทียม');pick(t)
   sessionStorage.removeItem('map-patrol');setAdminLink('/admin')
   window.history.replaceState(null,'','/patrol')
  }catch{}
 },[role])
 const village=selected&&assessment(selected.lat,selected.lng).inside&&locate(selected,villages)
 const defaults:Record<string,string|undefined>={...(village?{tambon:'บ่อหลวง',district:'ฮอด',province:'เชียงใหม่',region:'ภาคเหนือ'}:{}),...selected?.extra,...(selected?utm(selected):{})}
 return <main className={'min-h-screen bg-slate-50 text-slate-900 '+(role&&role!=='viewer'?'patrol-work':'')}>
 <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 p-5">
 <Link href="/" className="font-bold text-teal-800">← แผนที่บ่อหลวง</Link>
 <Link className={btn} href={adminLink}>{role?'ระบบเจ้าหน้าที่':'เข้าสู่ระบบเจ้าหน้าที่'}</Link></div></header>
 <div className="mx-auto max-w-6xl space-y-4 px-3 pt-4 pb-32 md:px-5">
 {role&&role!=='viewer'?<div className="flex flex-wrap items-center justify-between gap-2">
 <div><p className="text-sm font-semibold text-teal-800">เทศบาลตำบลบ่อหลวง · 13 หมู่บ้าน</p><h1 className="text-xl font-bold">ลาดตระเวนไฟป่า หมอกควัน และฝุ่นละออง</h1></div>
 <a href="#history" className="text-sm font-semibold text-teal-800 underline">ประวัติภารกิจ ({count})</a></div>:<section className="rounded-2xl bg-teal-900 p-6 text-white">
 <p className="text-sm font-semibold text-teal-100">เทศบาลตำบลบ่อหลวง · ศูนย์บัญชาการเหตุการณ์อำเภอฮอด (ส่วนหน้า)</p>
 <h1 className="my-2 text-2xl font-bold md:text-3xl">ลาดตระเวนไฟป่า หมอกควัน และฝุ่นละออง</h1>
 <p>พื้นที่รับผิดชอบ 13 หมู่บ้าน · ภารกิจขนาดใหญ่ · งบจัดสรรปี 2570 จำนวน 1,865,500 บาท</p>
 <details className="mt-3"><summary className="cursor-pointer font-semibold">บทบาทของศูนย์ฯ และที่มาของงบประมาณ</summary>
 <p className="mt-2">ติดตาม ประสาน และสนับสนุนการปฏิบัติงานของอำเภอฮอด เข้าควบคุมสถานการณ์และบรรเทาภัยเพื่อลดผลกระทบต่อชีวิต ทรัพย์สิน และสุขภาพประชาชน ตามคำสั่งอำเภอฮอด ข้อ 5.1 (6)</p>
 <p>ดำเนินงานตามแผนปฏิบัติงาน แผนการใช้จ่าย และระยะเวลาที่กำหนด ตามหนังสือจัดสรรเงินอุดหนุนป้องกันและควบคุมไฟป่า บัญชีแนบท้ายลำดับ 56 ยอดนี้เป็นงบจัดสรร ไม่ใช่ยอดเบิกจ่าย</p></details></section>}
 {msg&&<p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-950">{msg} · <Link href={adminLink} className="underline">เข้าสู่ระบบแล้วเลือกเมนูลาดตระเวน</Link></p>}
 {role&&role!=='viewer'&&<Readiness busy={busy} photo={!!preview} revision={[version,!!result.trim(),!!obstacles.trim(),time].join(':')}/>}
 {role&&<div className="space-y-4">
 {role!=='viewer'&&<div className="min-w-0"><LocationPanel mode={mode} switchMode={value=>{setMode(value);manual('','')}} selected={selected} pick={pick} reports={loadReports} busy={busy}/></div>}
 {role!=='viewer'&&<form id="patrol-form" inert={submitting} onSubmit={save} onInvalid={e=>{setAttempted(true);(e.target as HTMLElement).closest('details')?.setAttribute('open','')}} className="h-fit min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 [&_label]:block [&_label]:font-semibold [&_input]:mt-1 [&_input]:block [&_input]:w-full [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:p-3 [&_textarea]:mt-1 [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-slate-300 [&_textarea]:p-3">
 <h2 className="text-lg font-bold text-teal-900">ชุดปฏิบัติการ</h2>
 {attempted&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-950">โปรดตรวจช่องที่ยังไม่ครบก่อนส่ง</p>}
 <label>วันและเวลาปฏิบัติงาน (เวลาไทย)<input type="datetime-local" name="time" value={time} onChange={e=>setTime(e.target.value)} required/></label>
 <label>ชื่อผู้ออกปฏิบัติภารกิจ<input name="leader" maxLength={300} required/></label>
 <label>จำนวนผู้ปฏิบัติงาน (นาย)<input type="number" name="team_size" min="1" max="9999" required/></label>
 <input type="hidden" name="source" value={selected?.source??''}/>
 <input type="hidden" name="reference" value={selected?.extra?.reference??''}/>
 <h2 className="border-t border-slate-200 pt-4 text-lg font-bold text-teal-900">พื้นที่ปฏิบัติงาน</h2>
 <label>ชื่อพื้นที่ / หมู่บ้าน<input key={version} defaultValue={village?villageName(village):defaults.tambon||''} placeholder="เลือกตำแหน่งบนแผนที่" name="area"  maxLength={200} required/></label>
 {selected&&!assessment(selected.lat,selected.lng).inside&&<p className="rounded-lg bg-amber-50 p-2 font-bold text-amber-900">นอกเขตบ่อหลวง · ตรวจสอบพื้นที่รับผิดชอบก่อนบันทึก</p>}
 {selected&&<p className="text-sm font-semibold text-teal-800">{selected.source} · {selected.label}</p>}
 <div className="grid grid-cols-2 gap-3"><label>ละติจูด<input name="lat" readOnly={mode==="ประชาชนแจ้งเหตุ"} type="number" step="any" min="-90" max="90" required value={lat} onChange={e=>manual(e.target.value,lng)}/></label>
 <label>ลองจิจูด<input name="lng" readOnly={mode==="ประชาชนแจ้งเหตุ"} type="number" step="any" min="-180" max="180" required value={lng} onChange={e=>manual(lat,e.target.value)}/></label></div>
 <fieldset key={version} className="grid gap-3 sm:grid-cols-2">
 {(['tambon','district','province','region'] as const).map(k=><label key={k}>{fields[k]}<input name={k} maxLength={150} required defaultValue={defaults[k]??''}/></label>)}
 </fieldset>
 {lat&&lng&&<a className="block font-semibold text-teal-800 underline" href={'https://www.google.com/maps?q='+encodeURIComponent(lat+','+lng)} target="_blank" rel="noreferrer">ตรวจพิกัดใน Google Maps</a>}
 <details key={"more"+version} open={selected?.source==="ดาวเทียม"} className="rounded-xl border border-teal-200 bg-teal-50 p-4">
 <summary className="cursor-pointer font-bold text-teal-900">ข้อมูลจุดความร้อนและพื้นที่ป่า (ถ้ามี)</summary>
 <p className="my-2 text-sm">ระบบคำนวณ UTM 47N จากหมุด และเติมข้อมูลดาวเทียมเมื่อเลือกจุดสีส้ม ช่องที่ไม่มีข้อมูลเว้นว่างได้</p>
 <div className="grid gap-3">
 {Object.entries(fields).slice(6).map(([k,v])=><label key={k} className="min-w-0 text-sm">{v}<input defaultValue={defaults[k]??''} className="bg-white" type={k==='observed'?'datetime-local':'text'} name={k} maxLength={150}/></label>)}
 </div></details>
 <fieldset disabled={busy} className="space-y-3 rounded-xl border border-slate-200 p-3">
 <legend className="font-bold">ภาพถ่ายภารกิจ · {photos.length}/5 ภาพ</legend>
 <p className="text-sm">เลือกทีละภาพหรือหลายภาพ ภาพแรกเป็นภาพหลัก ภาพถัดไปจะรวมไว้ด้านล่าง</p>
 <div className="grid grid-cols-2 gap-2">
 <button type="button" id="camera" disabled={photos.length>=5} className="min-h-14 rounded-xl bg-teal-700 font-bold text-white disabled:opacity-50" onClick={()=>camera.current?.click()}>ถ่ายรูปใหม่</button>
 <button type="button" disabled={photos.length>=5} className={btn} onClick={()=>gallery.current?.click()}>เลือกจากคลัง</button></div>
 <input ref={camera} style={{display:'none'}} type="file" aria-label="กล้อง" accept="image/*" capture="environment" onChange={e=>addFiles(e.target)}/>
 <input ref={gallery} style={{display:'none'}} type="file" aria-label="คลังภาพ" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>addFiles(e.target)}/>
 <p className="text-xs text-slate-600">JPG, PNG หรือ WebP ไม่เกิน 10 MB ต่อภาพ</p>
 {photos.length>0&&<div className="flex flex-wrap gap-2">{photos.map((f,i)=><button key={i} type="button" className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-800" onClick={()=>choose(photos.filter((_,j)=>j!==i))}>ลบภาพ {i+1}</button>)}</div>}
 {preview?<figure><img src={preview.url} className="w-full rounded-lg" alt="ตัวอย่างภาพที่จะส่ง LINE"/><figcaption className="mt-2 text-sm">ภาพที่บันทึกและส่งเข้า LINE ทั้งสองกลุ่ม โปรดตรวจใบหน้า ข้อมูลส่วนบุคคล และพิกัดที่ติดมากับภาพ</figcaption></figure>:photos.length>0?<p>กำลังจัดภาพ…</p>:<p className="text-sm text-slate-600">กรุณาแนบภาพอย่างน้อย 1 ภาพ</p>}
 </fieldset>
 <h2 className="border-t border-slate-200 pt-4 text-lg font-bold text-teal-900">ผลการตรวจและการดำเนินงาน</h2>
 <div className="flex flex-wrap gap-2">{['ไม่พบเหตุ','พบกลุ่มควัน','พบไฟป่า','ควบคุมเพลิงได้แล้ว','ประสานขอกำลังเสริม'].map(text=><button type="button" key={text} disabled={result.includes(text)||(text==='ไม่พบเหตุ'?!!result.trim():result.includes('ไม่พบเหตุ'))||result.length+text.length+2>1200} className={btn+' text-sm'} onClick={()=>setResult(v=>v?v+' · '+text:text)}>{text}</button>)}</div>
 <label>ผลการตรวจ <span className="text-sm font-normal text-slate-600">{result.length}/1200</span><textarea name="result" value={result} onChange={e=>setResult(e.target.value)} maxLength={1200} required placeholder="แตะข้อความด้านบน หรือพิมพ์ผลการตรวจ"/></label>
 <button className={btn} type="button" disabled={!!obstacles.trim()} onClick={()=>setObstacles('ไม่มี')}>ไม่มีอุปสรรค</button>
 <label>ปัญหาและอุปสรรค<textarea name="obstacles" value={obstacles} onChange={e=>setObstacles(e.target.value)} maxLength={600} required placeholder="ระบุอุปสรรคหรือแตะปุ่มไม่มีอุปสรรค"/></label>
 <div className="rounded-xl bg-teal-50 p-4 text-sm leading-6 text-teal-950">
 <h3 className="font-bold">ตรวจภาพและข้อความก่อนส่ง</h3>
 <p>รายงานพร้อมภาพส่งทันทีถึง {groups.fire} และ {groups.village} เฉพาะกลุ่มสิงห์ไฟจะได้รับลิงก์พิกัด</p>
 <p>หลีกเลี่ยงใบหน้า เบอร์โทร และข้อมูลส่วนบุคคลในภาพและข้อความ <Link href="/privacy" target="_blank" className="underline">นโยบายความเป็นส่วนตัว</Link></p></div>
 </form>}
 <section id="history" className="min-w-0 space-y-3 lg:col-span-2"><h2 className="text-xl font-bold">ประวัติภารกิจ · {count} รายการ</h2>
 {!count&&<p>ยังไม่มีการบันทึกภารกิจ</p>}
 {list.map(p=><article key={p.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 wrap-anywhere">
 <p className="text-sm font-semibold text-teal-800">เลขภารกิจ {p.id.slice(0,12).toUpperCase()}</p><h3 className="text-lg font-bold">{p.area}</h3>
 <p>{new Date(p.occurred_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})} · {p.leader} · {p.team_size} นาย</p>
 {p.field_data&&Object.keys(p.field_data).length>0&&<details><summary className="cursor-pointer text-teal-800">ข้อมูลพื้นที่และจุดความร้อน</summary>{Object.entries(p.field_data).map(([k,v])=><p key={k}>{fields[k as keyof typeof fields]} · {v}</p>)}</details>}
 <p>ผลการตรวจ · {p.result}</p><p>อุปสรรค · {p.obstacles}</p>
 <div className="flex flex-wrap gap-3"><a className={btn} href={'https://www.google.com/maps?q='+p.lat+','+p.lng} target="_blank" rel="noreferrer">ดูพิกัด</a>
 <button className={btn} onClick={async()=>{try{const d=await api('GET',undefined,'?photo='+p.id);await Swal.fire({imageUrl:'data:image/jpeg;base64,'+d.photo,imageAlt:'ภาพภารกิจ',confirmButtonText:'ปิด'})}catch(e){await notice(e)}}}>ดูรูปภาพ</button></div>
 {(['fire','village'] as const).map(k=><p key={k} className="text-sm">{groups[k]} · {(k==='fire'?p.fire_sent:p.village_sent)?'LINE รับแล้ว':p.auto_send?'ยังไม่ยืนยันการส่ง':'รายงานเดิม'}</p>)}
 {p.auto_send&&(!p.fire_sent||!p.village_sent)&&(role==='approver'||role==='admin')&&<button className={btn} disabled={busy} onClick={()=>retry(p)}>ลองส่งกลุ่มที่ค้างอีกครั้ง</button>}</article>)}
 <div className="flex gap-3">{offset>0&&<button className={btn} onClick={()=>load(offset-10)}>ก่อนหน้า</button>}{offset+10<count&&<button className={btn} onClick={()=>load(offset+10)}>ถัดไป</button>}</div></section></div>}
 </div></main>
}
