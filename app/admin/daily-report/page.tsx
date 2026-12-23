'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import Share from '../../daily-report/Share'

export default function Official(){
 const today=new Date(Date.now()+25200000).toISOString().slice(0,10)
 const [day,setDay]=useState(today)
 const [image,setImage]=useState('')
 const [status,setStatus]=useState('กำลังตรวจสอบสิทธิ์')
 useEffect(()=>{
  const client=getBrowserSupabaseClient()
  if(!client){setStatus('ไม่สามารถเชื่อมต่อระบบเจ้าหน้าที่');return}
  const auth=client.auth
  const controller=new AbortController()
  let blob=''
  const clear=()=>{controller.abort();if(blob)URL.revokeObjectURL(blob)}
  const deny=()=>{clear();setImage('');setStatus('กรุณาเข้าสู่ระบบเจ้าหน้าที่')}
  const {data}=client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')deny()})
  async function open(){
   setStatus('กำลังตรวจสอบสิทธิ์และโหลดรายงาน')
   const {data:{session}}=await auth.getSession()
   if(controller.signal.aborted)return
   if(!session)return deny()
   const response=await fetch('/api/fire/infographic?daily=1&staff=1&day='+encodeURIComponent(day),{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',signal:controller.signal})
   if(response.status===401||response.status===403)return deny()
   if(response.status===404)return setStatus('ยังไม่มีรายงานสำหรับวันที่เลือก')
   if(!response.ok||!response.headers.get('content-type')?.startsWith('image/jpeg'))throw Error()
   const file=await response.blob()
   if(controller.signal.aborted)return
   blob=URL.createObjectURL(file)
   setImage(blob)
  }
  void open().catch(()=>{if(!controller.signal.aborted)setStatus('โหลดรายงานไม่ได้ กรุณาลองใหม่')})
  return ()=>{data.subscription.unsubscribe();clear()}
 },[day])
 return <main className="mx-auto max-w-2xl space-y-4 p-4">
 <Link href="/admin" className="underline">← ระบบเจ้าหน้าที่ / เข้าสู่ระบบ</Link>
 <h1 className="text-xl font-bold">รายงานประจำวันสำหรับเจ้าหน้าที่</h1>
 <label>วันที่รายงาน <input type="date" max={today} value={day} onChange={e=>{if(e.target.value&&day!==e.target.value){setImage('');setDay(e.target.value)}}}/></label>{image?<>
 <p>ลิงก์ในข้อความเปิดรายงานสาธารณะ</p>
 <Share image={image} date={day} title="รายงานประจำวัน" description="" official url={window.location.origin+'/daily-report?day='+day}/></>:<p role="status">{status}</p>}
 </main>
}
