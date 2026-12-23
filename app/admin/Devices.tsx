'use client'
import {useState,useEffect,useRef} from 'react'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
// Ordered by moo from lib/radar/geojson-validation.ts
const villageNames=["บ้านบ่อหลวง","บ้านวังกอง","บ้านขุน","บ้านนาฟ่อน","บ้านแม่ลายเหนือ","บ้านแม่ลายใต้","บ้านพุย","บ้านกิ่วลม","บ้านแม่สะนาม","บ้านเตียนอาง","บ้านบ่อสะแง๋","บ้านบ่อพะแวน","บ้านแม่หืด"]
function villageLabel(moo:number){return ('หมู่ '+moo+' '+(villageNames[moo-1]??'')).trim()}
type Device={id:string;leader:string;moo:number;activated_at:string|null;expires_at:string}
function Issued({code,hide}:{code:string;hide:()=>void}){
 const canvas=useRef<HTMLCanvasElement>(null)
 const [failed,setFailed]=useState(false)
 useEffect(()=>{
  let live=true
  void import('qrcode').then(qr=>{
   if(live&&canvas.current)return qr.toCanvas(canvas.current,'BL-PATROL:1:'+code,{width:244,margin:4,errorCorrectionLevel:'M'})
  }).catch(()=>{if(live)setFailed(true)})
  return ()=>{live=false}
 },[code])
 return <div className="my-3 rounded-xl border border-teal-200 bg-teal-50 p-3 text-center">
 <strong>เปิดใช้เครื่องเดียว · ใช้ภายใน 15 นาที</strong>
 {failed?<p>แสดง QR ไม่ได้ กรุณาพิมพ์รหัสด้านล่าง</p>:<canvas ref={canvas} aria-label="QR เปิดใช้โทรศัพท์อาสา" className="mx-auto my-2 max-w-full"/>}
 <p className="select-all font-mono text-lg font-bold">{code}</p>
 <p className="text-sm">ให้ผู้รับสแกนในหน้า Patrol หรือพิมพ์รหัสนี้ ห้ามแชร์ลงกลุ่ม</p>
 <button type="button" onClick={hide} className="min-h-11 font-semibold text-teal-900 underline">ซ่อน QR และรหัส</button>
 </div>
}
export default function Devices(){
 const [code,setCode]=useState('')
 useEffect(()=>{
  if(!code)return
  const timeout=setTimeout(()=>setCode(''),15*60*1000)
  return ()=>clearTimeout(timeout)
 },[code])
 const [list,setList]=useState<Device[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 async function run(body?:object){
  setBusy(true);setMessage('');setCode('')
  try{
   const token=(await getBrowserSupabaseClient()?.auth.getSession())?.data.session?.access_token
   const request=async(payload?:object)=>{
    const r=await fetch('/api/patrol-device',{method:payload?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined,cache:'no-store'})
    const d=await r.json()
    if(!r.ok)throw Error(d.error)
    return d
   }
   if(body){
    const d=await request(body)
    if(d.code)setCode(d.code);else setMessage('เพิกถอนแล้ว')
   }
   setList((await request()).data)
  }catch(e){setMessage(e instanceof Error?e.message:'ทำรายการไม่ได้')}finally{setBusy(false)}
 }
 return <details className="rounded-xl bg-white p-4 text-slate-900" onToggle={e=>{if(e.currentTarget.open)void run();else {setMessage('');setCode('')}}}>
 <summary className="cursor-pointer font-bold">โทรศัพท์อาสาดับไฟป่า · ออกรหัส / เพิกถอน</summary>
 <p className="my-3 text-sm">ตรวจสอบตัวผู้รับ แล้วให้เปิด /patrol บนเครื่องที่จะใช้จริง สแกน QR หรือกรอกรหัสเฉพาะเครื่อง ห้ามส่งลงกลุ่ม</p>
 <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void run({action:'issue',...Object.fromEntries(new FormData(e.currentTarget))})}}>
 <input required name="leader" maxLength={100} className="rounded border p-3" placeholder="ชื่อผู้ใช้งานหรือชุดปฏิบัติการ"/>
 <select required name="moo" aria-label="หมู่บ้าน" defaultValue="" className="w-full max-w-full rounded border p-3 sm:w-auto"><option value="">เลือกหมู่บ้าน</option>{villageNames.map((_,i)=><option key={i} value={i+1}>{villageLabel(i+1)}</option>)}</select>
 <button disabled={busy} className="rounded bg-teal-800 px-4 py-3 text-white">ออกรหัสและ QR</button></form>
 {code&&<Issued key={code} code={code} hide={()=>setCode('')}/>}
 <p role="status" className="my-3 select-all font-bold text-teal-800">{message}</p>
 <button disabled={busy} onClick={()=>run()} className="underline">โหลดรายการใหม่</button>
 {list.map(d=><div key={d.id} className="flex flex-wrap justify-between gap-2 border-t py-3">{d.leader} · {villageLabel(d.moo)} · {d.activated_at?'เปิดใช้แล้ว':'รอเปิดใช้'} · {d.id.slice(0,8)}
 <button disabled={busy} className="font-bold text-red-800" onClick={()=>{if(confirm('เพิกถอนสิทธิ์ '+d.leader+' เครื่อง '+d.id.slice(0,8)+'? รายการค้างจะส่งไม่ได้'))void run({action:'revoke',id:d.id})}}>เพิกถอน</button></div>)}
 </details>
}
