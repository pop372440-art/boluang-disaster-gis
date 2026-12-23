'use client'
import {useState} from 'react'
import Image from 'next/image'
export default function Share({title,date,description,image,url}:{title:string;date:string;description:string;image:string;url:string}){
 const [ready,setReady]=useState(false),[msg,setMsg]=useState(''),[file,setFile]=useState<File>()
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
 {ready?<div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
 <a className="rounded-lg bg-[#007942] px-2 py-3 text-center text-sm font-bold text-white" href={'https://line.me/R/share?text='+encodeURIComponent(title+' รอบ 07.00 น.\n'+description+'\n'+url)}>แชร์ผ่าน LINE</a>
 <button className={btn} onClick={share}>{file?'ส่งรูป':'เตรียมแชร์ภาพ'}</button>
 <button className={btn} onClick={async()=>{try{await navigator.clipboard.writeText(url);setMsg('คัดลอกลิงก์แล้ว')}catch{setMsg(url)}}}>คัดลอกลิงก์</button>
 <a className={btn} download={'BoLuang-'+date+'.jpg'} href={image}>ดาวน์โหลด JPG</a></div>:!msg&&<p>กำลังโหลดภาพ…</p>}
 <p role="status" className="break-all text-sm">{msg}</p></div>
 <a href={image}><Image unoptimized priority src={image} alt={title+' แผนที่ 13 หมู่บ้านและฝุ่น PM2.5'} width={1200} height={2000} className="h-auto w-full rounded-lg shadow-sm" onLoad={()=>setReady(true)} onError={()=>{setReady(false);setMsg('โหลดภาพไม่ได้ โปรดรีเฟรชหน้าอีกครั้ง')}}/></a>
 </section>
}
