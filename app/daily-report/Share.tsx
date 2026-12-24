'use client'
import {useRef,useState} from 'react'
import Image from 'next/image'
export default function Share({title,date,image,url,description,fileRound,official=false}:{fileRound?:string;official?:boolean;title:string;date:string;description:string;image:string;url:string}){
 const [ready,setReady]=useState(false),[msg,setMsg]=useState(''),[file,setFile]=useState<File>()
 const [afternoon,setAfternoon]=useState(false)
 const reportDate=new Intl.DateTimeFormat('th-TH-u-ca-buddhist',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Bangkok'}).format(new Date(date+'T07:00:00+07:00'))
 const message=!official?[title,'ข้อมูลเพื่อการเฝ้าระวัง ตำบลบ่อหลวง',description,url].join('\n'):[
  'เรียน นายกเทศมนตรีตำบลบ่อหลวง',
  'เพื่อโปรดทราบ',
  '',
  'ศูนย์อำนวยการเฉพาะกิจป้องกันและควบคุมไฟป่าและฝุ่นละออง PM2.5 ตำบลบ่อหลวง',
  'ขอรายงานสถานการณ์ไฟป่าและฝุ่นละออง PM2.5',
  'ประจำวันที่ '+reportDate+(afternoon?' รอบบ่าย (ข้อมูลรอบเช้า)':' รอบเช้า'),
  'รายละเอียดตามภาพที่แนบมาพร้อมนี้',url
 ].join('\n')
 const [mobile,setMobile]=useState(false)
 const [manual,setManual]=useState(false)
 async function copyReport(){
  try{
   await navigator.clipboard.writeText(message)
   setManual(false)
   setMsg('คัดลอกข้อความแล้ว เปิดแชตใน LINE PC แล้วกด '+(/Mac/.test(navigator.platform)?'⌘ + V':'Ctrl + V'))
  }catch{
   setManual(true)
   setMsg('เลือกข้อความด้านล่างแล้วคัดลอกไปวางใน LINE PC')
  }
 }
 const picture=useRef<HTMLImageElement>(null)
 const [busy,setBusy]=useState(false)
 async function copyImage(){
  setManual(false)
  setBusy(true)
  setMsg('กำลังคัดลอกภาพ…')
  try{
   const img=picture.current
   if(!img?.naturalWidth)throw Error()
   const canvas=document.createElement('canvas')
   canvas.width=img.naturalWidth
   canvas.height=img.naturalHeight
   const ctx=canvas.getContext('2d')
   if(!ctx)throw Error()
   ctx.drawImage(img,0,0)
   const png=new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error()),'image/png'))
   await navigator.clipboard.write([new ClipboardItem({'image/png':png})])
   setMsg('คัดลอกเฉพาะภาพแล้ว วางในแชตเดิมแล้วส่งได้เลย')
  }catch{
   setMsg('คัดลอกภาพไม่ได้ กรุณาดาวน์โหลด JPG แล้วลากไฟล์ลงในแชต LINE')
  }finally{setBusy(false)}
 }
 const btn='rounded-lg border border-slate-200 bg-white px-2 py-3 text-center font-bold text-sm'
 const [prepared,setPrepared]=useState(false)
 async function prepare(){
  try{
   if(!navigator.canShare||!navigator.share)return
   const res=await fetch(image)
   if(!res.ok||!res.headers.get('content-type')?.startsWith('image/jpeg'))return
   const f=new File([await res.blob()],'BoLuang-'+date+(fileRound?'-'+fileRound:'')+'.jpg',{type:'image/jpeg'})
   if(navigator.canShare({files:[f]}))setFile(f)
  }catch{}finally{setPrepared(true)}
 }
 async function combined(){
  if(!file)return
  setMsg('')
  try{
   await navigator.share({text:message,files:[file]})
   setMsg('ตรวจสอบใน LINE ว่ามีทั้งข้อความและภาพก่อนส่งซ้ำ')
  }catch(e){
   if((e as Error).name!=='AbortError')setMsg('แชร์พร้อมกันไม่ได้ กรุณาใช้ปุ่มแยกด้านล่าง')
  }
 }
 async function share(){
  try{
   if(!file){
    const res=await fetch(image)
    if(!res.ok||!res.headers.get('content-type')?.startsWith('image/jpeg'))throw Error()
    const f=new File([await res.blob()],'BoLuang-'+date+(fileRound?'-'+fileRound:'')+'.jpg',{type:'image/jpeg'})
    if(!navigator.canShare?.({files:[f]})){setMsg('เครื่องนี้ไม่รองรับการแชร์ภาพโดยตรง กรุณาดาวน์โหลด JPG');return}
    setFile(f);setMsg('ภาพพร้อมแล้ว แตะส่งรูปเพื่อเลือกแอป');return
   }
   await navigator.share({files:[file]});setMsg('')
  }catch(e){if((e as Error).name!=='AbortError')setMsg('แชร์ภาพไม่ได้ กรุณาดาวน์โหลด JPG')}
 }
 return <section className="min-w-0 space-y-3">
 <div className="sticky top-0 z-10 bg-[#eff4f1] py-2">
 {ready?<>{official&&<label className="mb-2 flex items-center gap-2 text-sm font-bold">ข้อความ LINE<select className="min-w-0 flex-1 rounded-lg border bg-white p-2" value={afternoon?"pm":"am"} onChange={e=>{setAfternoon(e.target.value==="pm");setMsg("");setManual(false)}}><option value="am">รอบเช้า 07.00 น.</option><option value="pm">ติดตามรอบบ่าย (ข้อมูลเช้า)</option></select></label>}
 {!mobile&&(file&&navigator.canShare?.({files:[file],text:message})?<><button onClick={combined} className="mb-1 w-full rounded-lg bg-[#006840] p-3 font-bold text-white">แชร์ข้อความ + ลิงก์ + ภาพ เลือก LINE</button><p className="mb-2 text-sm">ตรวจว่ามีทั้งข้อความและภาพก่อนส่ง หากไม่ครบให้ยกเลิกแล้วใช้ปุ่มแยก</p></>:<p className="mb-2 text-sm">{prepared?"เครื่องนี้ไม่รองรับการแชร์รวม ใช้ปุ่มแยกด้านล่าง":"กำลังเตรียมภาพสำหรับแชร์…"}</p>)}
 <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
 {mobile?<a className="rounded-lg bg-[#007942] px-2 py-3 text-center text-sm font-bold text-white" href={'https://line.me/R/share?text='+encodeURIComponent(message)}>1. แชร์ข้อความและลิงก์</a>:<button className="rounded-lg bg-[#007942] px-2 py-3 text-sm font-bold text-white" disabled={busy} onClick={copyReport}>1. คัดลอกข้อความและลิงก์</button>}
 {mobile?<button className={btn} onClick={share}>{file?'2. แชร์ภาพเต็ม':'2. เตรียมแชร์ภาพ'}</button>:<button disabled={busy} className="rounded-lg bg-[#11445a] px-2 py-3 text-sm font-bold text-white" onClick={copyImage}>2. คัดลอกภาพ (ไม่มีลิงก์)</button>}
 {!mobile&&<><button className={btn} onClick={async()=>{try{await navigator.clipboard.writeText(url);setMsg('คัดลอกลิงก์แล้ว')}catch{setMsg(url)}}}>คัดลอกลิงก์</button>
 <a className={btn} download={'BoLuang-'+date+(fileRound?'-'+fileRound:'')+'.jpg'} href={image}>ดาวน์โหลด JPG</a></>}</div>{!mobile&&<p className="mt-2 text-sm">วางและส่งข้อความใน LINE PC ก่อน แล้วกลับมาคัดลอกภาพและวางส่งในแชตเดิม</p>}</>:!msg&&<p>กำลังโหลดภาพ…</p>}
 <p role="status" className="break-all text-sm">{msg}</p>
 {manual&&<textarea aria-label="ข้อความรายงาน LINE" className="w-full rounded border p-2 text-sm" readOnly rows={5} value={message} onFocus={e=>e.target.select()}/>}
 {!mobile&&ready&&typeof navigator.share==='function'&&<button className="text-sm font-bold text-green-800 underline" onClick={async()=>{try{await navigator.share({text:message})}catch(e){if((e as Error).name!=='AbortError')await copyReport()}}}>แชร์ผ่านระบบเครื่อง (เลือก LINE หากมี)</button>}
 </div>
 {mobile&&<div className="rounded-xl bg-[#e1f6dc] p-3 text-sm leading-relaxed text-[#103c32]">
 <p className="whitespace-pre-line">{message.slice(0,-url.length).trimEnd()}</p>
 <a className="block break-all text-blue-800 underline" href={url}>{url}</a>
 </div>}
 <Image ref={picture} unoptimized priority src={image} alt={title+' แผนที่ 13 หมู่บ้านและฝุ่น PM2.5'} width={1200} height={2234} className={mobile?'block h-auto w-full max-w-none shadow-sm max-md:-mx-4 max-md:w-[calc(100%+2rem)]':'h-auto w-full rounded-lg shadow-sm'} onLoad={()=>{setMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));setReady(true);void prepare()}} onError={()=>{setReady(false);setMsg('โหลดภาพไม่ได้ โปรดรีเฟรชหน้าอีกครั้ง')}}/>
 {mobile&&<div className="space-y-2 pb-3">
 {file&&navigator.canShare?.({files:[file],text:message})&&<button className={btn+' w-full'} onClick={combined}>ลองแชร์ทั้งสองส่วนพร้อมกัน</button>}
 <a className={btn+' block'} download={'BoLuang-'+date+(fileRound?'-'+fileRound:'')+'.jpg'} href={image}>ดาวน์โหลดภาพ JPG</a>
 </div>}
 </section>
}
