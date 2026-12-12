'use client'
import {useState} from 'react'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
type Device={id:string;leader:string;moo:number;activated_at:string|null;expires_at:string}
export default function Devices(){
 const [list,setList]=useState<Device[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 async function run(body?:object){
  setBusy(true);setMessage('')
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
    setMessage(d.code?'รหัสใช้ครั้งเดียว '+d.code+' · ใช้ภายใน 15 นาที':'เพิกถอนแล้ว')
   }
   setList((await request()).data)
  }catch(e){setMessage(e instanceof Error?e.message:'ทำรายการไม่ได้')}finally{setBusy(false)}
 }
 return <details className="rounded-xl bg-white p-4 text-slate-900" onToggle={e=>{if(e.currentTarget.open)void run();else setMessage('')}}>
 <summary className="cursor-pointer font-bold">โทรศัพท์อาสาดับไฟป่า · ออกรหัส / เพิกถอน</summary>
 <p className="my-3 text-sm">ตรวจสอบตัวผู้รับ แล้วให้เปิด /patrol บนเครื่องที่จะใช้จริง กรอกรหัสเฉพาะเครื่อง ห้ามส่งลงกลุ่ม</p>
 <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void run({action:'issue',...Object.fromEntries(new FormData(e.currentTarget))})}}>
 <input required name="leader" maxLength={100} className="rounded border p-3" placeholder="ชื่อผู้ใช้งานหรือชุดปฏิบัติการ"/>
 <select required name="moo" aria-label="หมู่บ้าน" defaultValue="" className="rounded border p-3"><option value="">เลือกหมู่บ้าน</option>{Array.from({length:13},(_,i)=><option key={i} value={i+1}>หมู่ {i+1}</option>)}</select>
 <button disabled={busy} className="rounded bg-teal-800 px-4 py-3 text-white">ออกรหัส</button></form>
 <p role="status" className="my-3 select-all font-bold text-teal-800">{message}</p>
 <button disabled={busy} onClick={()=>run()} className="underline">โหลดรายการใหม่</button>
 {list.map(d=><div key={d.id} className="flex flex-wrap justify-between gap-2 border-t py-3">{d.leader} · หมู่ {d.moo} · {d.activated_at?'เปิดใช้แล้ว':'รอเปิดใช้'} · {d.id.slice(0,8)}
 <button disabled={busy} className="font-bold text-red-800" onClick={()=>{if(confirm('เพิกถอนสิทธิ์ '+d.leader+' เครื่อง '+d.id.slice(0,8)+'? รายการค้างจะส่งไม่ได้'))void run({action:'revoke',id:d.id})}}>เพิกถอน</button></div>)}
 </details>
}
