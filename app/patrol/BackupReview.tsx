'use client'
import { useState } from 'react'
import { fieldHeaders } from './device'

type Photo = { index:number, digest:string, jpeg:string }
export default function BackupReview({id}:{id:string}){
 const [photos,setPhotos]=useState<Photo[]>([])
 const [choices,choose]=useState<Record<number,boolean>>({})
 const [busy,lock]=useState(false)
 const [message,show]=useState('')
 const [loaded,mark]=useState<number[]>([])
 function close(){setPhotos([]);choose({});mark([])}
 async function submit(approve:boolean){
  if(busy)return
  lock(true)
  show(approve?'กำลังตรวจสอบผลสำรอง…':'กำลังตรวจสิทธิ์…')
  try{
   const headers=new Headers(await fieldHeaders())
   headers.set('Content-Type','application/json')
   const response=await fetch('/api/staff/patrol/backup',{method:'POST',headers,cache:'no-store',
    body:JSON.stringify({id,action:approve?'approve':'review',decisions:approve?photos.map(({index,digest})=>({index,digest,approved:choices[index]})):[]})})
   if(!response.ok){close();show(response.status===409?'ทะเบียนหรือหลักฐานยังไม่ตรงกัน กรุณารอตรวจใหม่':response.status===503?'ยังไม่ได้เชื่อมบริการสำรอง Google Drive':response.status===403?'ไม่มีสิทธิ์รับรอง':'ยังยืนยันผลไม่ได้ กรุณาตรวจใหม่');return}
   const data=await response.json()
   if(approve){close();show(data.verified===true?'ตรวจไฟล์ภาพและ PDF บน Drive แล้ว':'ยังยืนยันผลไม่ได้');return}
   setPhotos(data.photos)
   show('ตรวจทุกภาพ หากพบใบหน้า ชื่อ ทะเบียนรถ เบอร์โทร หรือไม่แน่ใจ ให้เลือกข้าม')
  }catch{close();show('เชื่อมต่อไม่ได้ ยังยืนยันผลไม่ได้')}
  finally{lock(false)}
 }
 return <section className="space-y-3 border-t pt-3">
 <p role="status">{message}</p>
 {!photos.length?<button type="button" disabled={busy} onClick={()=>submit(false)}>ตรวจภาพเพื่อสำรองใน Google Drive</button>:<>
 {photos.map(({index,jpeg})=><fieldset key={index} disabled={busy}>
 <legend>ภาพที่ {index+1}</legend>
 {/* eslint-disable-next-line @next/next/no-img-element */}
 <img alt={'ภาพที่ '+(index+1)} src={'data:image/jpeg;base64,'+jpeg} onLoad={()=>mark(old=>[...new Set([...old,index])])} onError={()=>{close();show('เปิดภาพไม่ได้ กรุณาตรวจใหม่')}}/>
 {[true,false].map(value=><label className="inline-block p-3" key={String(value)}><input type="radio" name={id+'-'+index} disabled={value&&!loaded.includes(index)} checked={choices[index]===value} onChange={()=>choose({...choices,[index]:value})}/> {value?'ผ่าน':'ข้าม'}</label>)}
 </fieldset>)}
 <button type="button" disabled={busy||photos.some(p=>choices[p.index]===undefined)||!photos.some(p=>choices[p.index])} onClick={()=>submit(true)}>รับรองและสำรองทันที</button>
 <button type="button" disabled={busy} className="ml-4" onClick={()=>{close();show('ยกเลิกการตรวจแล้ว')}}>ยกเลิก</button>
 </>}
 </section>
}
