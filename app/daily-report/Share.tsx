'use client'
import {useState} from 'react'
import Image from 'next/image'
export default function Share({title,date,image,url}:{title:string;date:string;description:string;image:string;url:string}){
 const [ready,setReady]=useState(false),[msg,setMsg]=useState(''),[file,setFile]=useState<File>()
 const [afternoon,setAfternoon]=useState(false)
 const reportDate=new Intl.DateTimeFormat('th-TH-u-ca-buddhist',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Bangkok'}).format(new Date(date+'T07:00:00+07:00'))
 const message=[
  'เรียน นายกเทศมนตรีตำบลบ่อหลวง',
  'ในฐานะผู้อำนวยการศูนย์ฯ',
  '',
  'ศูนย์อำนวยการป้องกันและควบคุมไฟป่าและฝุ่นละออง PM2.5 ตำบลบ่อหลวง ขอรายงานสถานการณ์ไฟป่าและฝุ่นละออง PM2.5 ในพื้นที่ตำบลบ่อหลวง อำเภอฮอด จังหวัดเชียงใหม่',
  'ประจำวันที่ '+reportDate+(afternoon?' (ติดตามรอบบ่าย โดยใช้ข้อมูลรอบเช้า 07.00 น.)':' รอบเช้า 07.00 น.'),
  '',
  'จึงเรียนมาเพื่อโปรดทราบ',
  'รายละเอียดตามภาพและลิงก์ด้านล่าง',
  url
 ].join('\n')
 const [mobile,setMobile]=useState(false)
 const [manual,setManual]=useState(false)
 async function copyReport(){
  try{
   await navigator.clipboard.writeText(message)
   setManual(false)
   setMsg('คัดลอกรายงานพร้อมลิงก์แล้ว เปิดกลุ่มสิงห์ไฟบ่อหลวงใน LINE PC แล้วกด '+(/Mac/.test(navigator.platform)?'⌘ + V':'Ctrl + V'))
  }catch{
   setManual(true)
   setMsg('เลือกข้อความด้านล่างแล้วคัดลอกไปวางใน LINE PC')
  }
 }
 const btn='rounded-lg border border-slate-200 bg-white px-2 py-3 text-center font-bold text-sm'
 async function share(){
  try{
   if(!file){
    const res=await fetch(image)
    if(!res.ok||!res.headers.get('content-type')?.startsWith('image/jpeg'))throw Error()
    const f=new File([await res.blob()],'BoLuang-'+date+'.jpg',{type:'image/jpeg'})
    if(!navigator.canShare?.({files:[f]})){setMsg('เครื่องนี้ไม่รองรับการแชร์ภาพโดยตรง กรุณาดาวน์โหลด JPG');return}
    setFile(f);setMsg('ภาพพร้อมแล้ว แตะส่งรูปเพื่อเลือกแอป');return
   }
   await navigator.share({files:[file]});setMsg('')
  }catch(e){if((e as Error).name!=='AbortError')setMsg('แชร์ภาพไม่ได้ กรุณาดาวน์โหลด JPG')}
 }
 return <section className="min-w-0 space-y-3">
 <div className="sticky top-0 z-10 bg-[#eff4f1] py-2">
 {ready?<><label className="mb-2 flex items-center gap-2 text-sm font-bold">ข้อความ LINE<select className="min-w-0 flex-1 rounded-lg border bg-white p-2" value={afternoon?"pm":"am"} onChange={e=>{setAfternoon(e.target.value==="pm");setMsg("");setManual(false)}}><option value="am">รอบเช้า 07.00 น.</option><option value="pm">ติดตามรอบบ่าย (ข้อมูลเช้า)</option></select></label><div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
 {mobile?<a className="rounded-lg bg-[#007942] px-2 py-3 text-center text-sm font-bold text-white" href={'https://line.me/R/share?text='+encodeURIComponent(message)}>แชร์ผ่าน LINE</a>:<button className="rounded-lg bg-[#007942] px-2 py-3 text-sm font-bold text-white" onClick={copyReport}>คัดลอกส่ง LINE PC</button>}
 <button className={btn} onClick={share}>{file?'ส่งรูป':'เตรียมแชร์ภาพ'}</button>
 <button className={btn} onClick={async()=>{try{await navigator.clipboard.writeText(url);setMsg('คัดลอกลิงก์แล้ว')}catch{setMsg(url)}}}>คัดลอกลิงก์</button>
 <a className={btn} download={'BoLuang-'+date+'.jpg'} href={image}>ดาวน์โหลด JPG</a></div></>:!msg&&<p>กำลังโหลดภาพ…</p>}
 <p role="status" className="break-all text-sm">{msg}</p>
 {manual&&<textarea aria-label="ข้อความรายงาน LINE" className="w-full rounded border p-2 text-sm" readOnly rows={5} value={message} onFocus={e=>e.target.select()}/>}
 {!mobile&&ready&&typeof navigator.share==='function'&&<button className="text-sm font-bold text-green-800 underline" onClick={async()=>{try{await navigator.share({text:message})}catch(e){if((e as Error).name!=='AbortError')await copyReport()}}}>แชร์ผ่านระบบเครื่อง (เลือก LINE หากมี)</button>}
 </div>
 <a href={image}><Image unoptimized priority src={image} alt={title+' แผนที่ 13 หมู่บ้านและฝุ่น PM2.5'} width={1200} height={2234} className="h-auto w-full rounded-lg shadow-sm" onLoad={()=>{setMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));setReady(true)}} onError={()=>{setReady(false);setMsg('โหลดภาพไม่ได้ โปรดรีเฟรชหน้าอีกครั้ง')}}/></a>
 </section>
}
