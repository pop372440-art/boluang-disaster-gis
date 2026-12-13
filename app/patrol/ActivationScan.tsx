'use client'
import {useEffect,useRef,useState} from 'react'

async function read(source:HTMLVideoElement|ImageBitmap,width:number,height:number){
 const {default:decode}=await import('jsqr')
 const scale=Math.min(1,960/Math.max(width,height))
 const canvas=document.createElement('canvas')
 canvas.width=Math.round(width*scale)
 canvas.height=Math.round(height*scale)
 const ctx=canvas.getContext('2d')!
 ctx.drawImage(source,0,0,canvas.width,canvas.height)
 const image=ctx.getImageData(0,0,canvas.width,canvas.height)
 const qr=decode(image.data,image.width,image.height,{inversionAttempts:'dontInvert'})
 if(!qr)return null
 const code=/^BL-PATROL:1:([a-f0-9]{4}(?:-[a-f0-9]{4}){3})$/i.exec(qr.data)?.[1]
 if(!code)throw Error('QR นี้ไม่ใช่รหัสเปิดเครื่องอาสาบ่อหลวง กรุณาใช้ QR ที่ศูนย์ออกให้')
 return code
}

export default function ActivationScan({found,disabled,reset}:{reset:()=>void;found:(code:string)=>void;disabled:boolean}){
 const [open,setOpen]=useState(false)
 const [error,setError]=useState('')
 const [reading,setReading]=useState(false)
 const video=useRef<HTMLVideoElement>(null)
 const file=useRef<HTMLInputElement>(null)
 const onFound=useRef(found)
 onFound.current=found
 useEffect(()=>{
  if(!open||disabled)return
  const el=video.current!
  let live=true,stream:MediaStream|undefined,timer:number|undefined
  function stop(){
   live=false
   clearTimeout(timer)
   stream?.getTracks().forEach(track=>track.stop())
   el.srcObject=null
  }
  function close(){stop();setOpen(false)}
  function hide(){if(document.hidden)close()}
  async function frame(){
   if(!live)return
   try{
    if(el.readyState>=2&&el.videoWidth){
     const code=await read(el,el.videoWidth,el.videoHeight)
     if(!live)return
     if(code){close();onFound.current(code);return}
    }
    timer=window.setTimeout(frame,250)
   }catch(e){
    if(live){close();setError(e instanceof Error&&e.message.startsWith('QR')?e.message:'อ่าน QR ไม่ได้ กรุณาลองใหม่หรือพิมพ์รหัส')}
   }
  }
  async function start(){
   try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false})
    if(!live){stop();return}
    el.srcObject=stream
    await el.play()
    void frame()
   }catch{
    if(live){close();setError('เปิดกล้องไม่ได้ กรุณาอนุญาตใช้กล้อง เลือกรูป QR หรือพิมพ์รหัสแทน')}
   }
  }
  void start()
  document.addEventListener('visibilitychange',hide)
  window.addEventListener('pagehide',close)
  return ()=>{stop();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',close)}
 },[open,disabled])
 async function image(f:File){
  reset();setError('');setReading(true)
  try{
   if(f.size>12*1024*1024)throw Error('QR ต้องเป็นภาพขนาดไม่เกิน 12 MB')
   const bitmap=await createImageBitmap(f)
   try{
    const code=await read(bitmap,bitmap.width,bitmap.height)
    if(!code)throw Error('QR ไม่ชัดหรือไม่พบในภาพ กรุณาลองใหม่')
    found(code)
   }finally{bitmap.close()}
  }catch(e){setError(e instanceof Error&&e.message.startsWith('QR')?e.message:'เปิดภาพไม่ได้ กรุณาเลือกรูป QR ใหม่')}
  finally{setReading(false)}
 }
 return <div className="space-y-2 text-center">
 {open&&<><video ref={video} muted playsInline className="max-h-[36dvh] w-full rounded-xl bg-slate-900 object-contain"/>
 <p role="status">เล็งกล้องให้เห็น QR ทั้งสี่มุม</p></>}
 <button type="button" disabled={disabled||reading} onClick={()=>{if(!open)reset();setError('');setOpen(!open)}} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-800 px-3 font-bold text-white">
 <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 13v4h4v4m3-8v4m-7 2v3m6-1h2"/></svg>
 {open?'ปิดกล้อง':'สแกน QR Code จากศูนย์'}</button>
 <input ref={file} type="file" hidden aria-label="ไฟล์ QR" accept="image/*" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void image(f)}}/>
 <button type="button" disabled={disabled||reading} className="min-h-11 font-semibold text-teal-800 underline" onClick={()=>{setOpen(false);file.current?.click()}}>{reading?'กำลังอ่านภาพ…':'เลือกรูป QR จากเครื่อง'}</button>
 {error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
 </div>
}
