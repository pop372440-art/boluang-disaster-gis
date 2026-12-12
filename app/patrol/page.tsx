'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import Swal from 'sweetalert2'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import {groups,patrolText,type Patrol} from '@/lib/staff/patrol'

const api=async(method='GET',body?:BodyInit,query='')=>{
 const session=(await getBrowserSupabaseClient()?.auth.getSession())?.data.session
 if(!session)throw Error('กรุณาเข้าสู่ระบบเจ้าหน้าที่')
 const r=await fetch('/api/staff/patrol'+query,{method,body,headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'})
 const data=await r.json()
 if(!r.ok)throw Error(data.error||'ทำรายการไม่ได้')
 return data
}
const notice=(e:unknown)=>Swal.fire({icon:'error',title:'ตรวจสอบรายการ',text:e instanceof Error?e.message:'กรุณาลองอีกครั้ง'})
const btn='inline-flex min-h-11 items-center justify-center rounded-xl border border-teal-700 px-4 py-2 font-semibold text-teal-900 hover:bg-teal-50 disabled:opacity-60'
const now=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,16)
async function compress(f:File){
 const img=await createImageBitmap(f)
 const c=document.createElement('canvas'),scale=Math.min(1,1440/Math.max(img.width,img.height))
 c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale)
 c.getContext('2d')!.drawImage(img,0,0,c.width,c.height);img.close()
 return new Promise<Blob>((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error('ย่อภาพไม่ได้')),'image/jpeg',0.84))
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
  const sub=getBrowserSupabaseClient()?.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){setList([]);setRole('');setMsg('กรุณาเข้าสู่ระบบเจ้าหน้าที่');Swal.close()}})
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
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const form=e.currentTarget, data=new FormData(form)
  if(!(await Swal.fire({title:'บันทึกผลลาดตระเวน?',text:'บันทึกภายในศูนย์ฯ ก่อน ผู้อนุมัติเลือกส่ง LINE ภายหลัง',showCancelButton:true,confirmButtonText:'บันทึก',cancelButtonText:'กลับไปแก้ไข'})).isConfirmed)return
  setBusy(true)
  try{
   data.set('photo',await compress(data.get('photo') as File),'patrol.jpg')
   await api('POST',data);form.reset();setLat('');setLng('');setTime(now());await load(0)
   await Swal.fire('บันทึกแล้ว','ตรวจรายการในประวัติภารกิจ','success')
  }catch(e){await notice(e)}finally{setBusy(false)}
 }
 async function send(p:Patrol,channel:keyof typeof groups){
  const confirmed=await Swal.fire({title:'ส่งถึง '+groups[channel],text:patrolText(p,channel),customClass:{htmlContainer:'whitespace-pre-line text-left'},showCancelButton:true,confirmButtonText:'ยืนยันส่ง LINE',cancelButtonText:'ยกเลิก'})
  if(!confirmed.isConfirmed)return
  setBusy(true)
  try{await api('PATCH',JSON.stringify({id:p.id,channel}));await load(offset);await Swal.fire('LINE รับข้อความแล้ว',groups[channel],'success')}
  catch(e){await notice(e)}finally{setBusy(false)}
 }
 function gps(){
  if(!navigator.geolocation)return notice(Error('อุปกรณ์ไม่รองรับ GPS กรุณากรอกพิกัด'))
  navigator.geolocation.getCurrentPosition(({coords})=>{setLat(coords.latitude.toFixed(6));setLng(coords.longitude.toFixed(6))},()=>void notice(Error('เปิดสิทธิ์ตำแหน่งหรือกรอกพิกัดด้วยตนเอง')),{enableHighAccuracy:true,timeout:15000})
 }
 return <main className="min-h-screen bg-slate-50 text-slate-900">
 <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 p-5">
 <Link href="/" className="font-bold text-teal-800">← แผนที่บ่อหลวง</Link>
 <Link className={btn} href="/admin">{role?'ระบบเจ้าหน้าที่':'เข้าสู่ระบบเจ้าหน้าที่'}</Link></div></header>
 <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
 <section className="rounded-2xl bg-teal-900 p-6 text-white">
 <p className="text-sm font-semibold text-teal-100">เทศบาลตำบลบ่อหลวง · ศูนย์บัญชาการเหตุการณ์อำเภอฮอด (ส่วนหน้า)</p>
 <h1 className="my-2 text-2xl font-bold md:text-3xl">ลาดตระเวนไฟป่า หมอกควัน และฝุ่นละออง</h1>
 <p>พื้นที่รับผิดชอบ 13 หมู่บ้าน · ภารกิจขนาดใหญ่ · งบจัดสรรปี 2570 จำนวน 1,865,500 บาท</p>
 <details className="mt-3"><summary className="cursor-pointer font-semibold">บทบาทของศูนย์ฯ และที่มาของงบประมาณ</summary>
 <p className="mt-2">ติดตาม ประสาน และสนับสนุนการปฏิบัติงานของอำเภอฮอด เข้าควบคุมสถานการณ์และบรรเทาภัยเพื่อลดผลกระทบต่อชีวิต ทรัพย์สิน และสุขภาพประชาชน ตามคำสั่งอำเภอฮอด ข้อ 5.1 (6)</p>
 <p>ดำเนินงานตามแผนปฏิบัติงาน แผนการใช้จ่าย และระยะเวลาที่กำหนด ตามหนังสือจัดสรรเงินอุดหนุนป้องกันและควบคุมไฟป่า บัญชีแนบท้ายลำดับ 56 ยอดนี้เป็นงบจัดสรร ไม่ใช่ยอดเบิกจ่าย</p></details></section>
 <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
 <div><h2 className="font-bold">ไฟล์จุดความร้อน NOAA-20 · 11 ธ.ค. 2569 เวลา 02.27 น.</h2><p className="text-sm text-slate-600">ข้อมูลอ้างอิง 1 จุด ต.บ่อสลี อ.ฮอด พื้นที่แม่โถ · อยู่นอกตำบลบ่อหลวง</p></div>
 <a className={btn} href="/api/fire/download" download>ดาวน์โหลด Excel ↓</a></section>
 {msg&&<p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-950">{msg} · <Link href="/admin" className="underline">เข้าสู่ระบบแล้วเลือกเมนูลาดตระเวน</Link></p>}
 {role&&<div className="grid gap-5 lg:grid-cols-2">
 {role!=='viewer'&&<form onSubmit={save} className="h-fit min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 [&_label]:block [&_label]:font-semibold [&_input]:mt-1 [&_input]:block [&_input]:w-full [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:p-3 [&_textarea]:mt-1 [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-slate-300 [&_textarea]:p-3">
 <h2 className="text-xl font-bold">บันทึกผลการออกปฏิบัติภารกิจ</h2>
 <label>วันและเวลาปฏิบัติงาน (เวลาไทย)<input type="datetime-local" name="time" value={time} onChange={e=>setTime(e.target.value)} required/></label>
 <label>ชื่อผู้ออกปฏิบัติภารกิจ<input name="leader" maxLength={300} required/></label>
 <label>จำนวนผู้ปฏิบัติงาน (นาย)<input type="number" name="team_size" min="1" max="9999" required/></label>
 <label>พื้นที่ / หมู่บ้าน<input name="area" maxLength={200} required/></label>
 <button className={btn} type="button" onClick={gps}>ใช้พิกัด GPS ปัจจุบัน</button>
 <div className="grid grid-cols-2 gap-3"><label>ละติจูด<input name="lat" type="number" step="any" min="-90" max="90" required value={lat} onChange={e=>setLat(e.target.value)}/></label>
 <label>ลองจิจูด<input name="lng" type="number" step="any" min="-180" max="180" required value={lng} onChange={e=>setLng(e.target.value)}/></label></div>
 <label>ภาพประกอบภารกิจ<input type="file" accept="image/*" name="photo" required/></label>
 <p className="text-sm text-slate-600">พื้นที่ ผลตรวจ และอุปสรรคจะปรากฏใน LINE เมื่ออนุมัติ โปรดเว้นชื่อและเบอร์โทรในช่องเหล่านี้</p>
 <label>ผลการตรวจและการดำเนินงาน<textarea name="result" maxLength={1200} required placeholder="สิ่งที่พบ พื้นที่เสียหาย และการประสานงาน"/></label>
 <label>ปัญหาและอุปสรรค<textarea name="obstacles" maxLength={600} required placeholder="หากไม่พบ ให้ระบุ ไม่มี"/></label>
 <button disabled={busy} className="w-full rounded-xl bg-teal-700 p-3 font-bold text-white disabled:opacity-60">บันทึกผลลาดตระเวน</button></form>}
 <section className="min-w-0 space-y-3"><h2 className="text-xl font-bold">ประวัติภารกิจ · {count} รายการ</h2>
 {!count&&<p>ยังไม่มีการบันทึกภารกิจ</p>}
 {list.map(p=><article key={p.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 wrap-anywhere">
 <h3 className="text-lg font-bold">{p.area}</h3>
 <p>{new Date(p.occurred_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})} · {p.leader} · {p.team_size} นาย</p>
 <p>ผลการตรวจ · {p.result}</p><p>อุปสรรค · {p.obstacles}</p>
 <div className="flex flex-wrap gap-3"><a className={btn} href={'https://www.google.com/maps?q='+p.lat+','+p.lng} target="_blank" rel="noreferrer">ดูพิกัด</a>
 <button className={btn} onClick={async()=>{try{const d=await api('GET',undefined,'?photo='+p.id);await Swal.fire({imageUrl:'data:image/jpeg;base64,'+d.photo,imageAlt:'ภาพภารกิจ',confirmButtonText:'ปิด'})}catch(e){await notice(e)}}}>ดูรูปภาพ</button></div>
 {(['fire','village'] as const).map(k=>{const sent=k==='fire'?p.fire_sent:p.village_sent;return <div key={k}>{sent?<p className="text-teal-800">✓ {groups[k]} · LINE รับแล้ว</p>:role==='approver'||role==='admin'?<button className={btn} disabled={busy} onClick={()=>send(p,k)}>ตรวจและส่ง LINE · {groups[k]}</button>:<p>รอผู้อนุมัติส่ง · {groups[k]}</p>}</div>})}</article>)}
 <div className="flex gap-3">{offset>0&&<button className={btn} onClick={()=>load(offset-10)}>ก่อนหน้า</button>}{offset+10<count&&<button className={btn} onClick={()=>load(offset+10)}>ถัดไป</button>}</div></section></div>}
 </div></main>
}
