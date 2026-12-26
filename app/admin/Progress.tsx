import {useState} from 'react'
import {History,type EventRow} from '../status/History'

async function compress(file:File){
 const bitmap=await createImageBitmap(file)
 const canvas=document.createElement('canvas'),ratio=Math.min(1,1440/Math.max(bitmap.width,bitmap.height))
 canvas.width=Math.round(bitmap.width*ratio);canvas.height=Math.round(bitmap.height*ratio)
 canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close()
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('อ่านภาพไม่ได้')),'image/jpeg',0.78))
}
export default function Progress({id,trial,call,edit}:{id:string;trial:boolean;call:(path:string,init:RequestInit)=>Promise<any>;edit:boolean}){
 const [events,show]=useState<EventRow[]>([]),[busy,wait]=useState(false),[msg,say]=useState('')
 async function run(form?:HTMLFormElement){
 wait(true);say('')
 const send=(body:FormData)=>{body.set('id',id);body.set('trial',String(trial));return call('/api/staff/progress',{method:'POST',body})}
 try{
 if(form){
 const b=new FormData(form),file=b.get('photo')
 if(file instanceof File&&file.size)b.set('photo',await compress(file),'photo.jpg')
 await send(b);form.reset();say('บันทึกแล้ว')
 }
 const b=new FormData();b.set('action','list');show((await send(b)).events)
 }catch(e){say(e instanceof Error?e.message:'โหลดข้อมูลไม่ได้')}finally{wait(false)}
 }
 return <><details className="my-3 rounded-xl border border-slate-200 p-3" onToggle={e=>{if(e.currentTarget.open)void run()}}>
 <summary className="cursor-pointer py-2 font-bold text-teal-800">ประวัติการดำเนินงานและหลักฐาน</summary>
 <History items={events}/>
 <button type="button" className="underline" disabled={busy} onClick={()=>run()}>โหลดประวัติและภาพใหม่</button>
 </details>{edit&&<details><summary className="cursor-pointer py-3 text-sky-800">อัปเดตความคืบหน้า (ถ้ามี)</summary><form className="mt-4 space-y-3" onSubmit={e=>{e.preventDefault();void run(e.currentTarget)}}>
 <input type="hidden" name="step" value="ระหว่างดำเนินการ"/>
 <details><summary>รายละเอียดเพิ่มเติม</summary><label className="block">บันทึกภายใน<textarea name="private" maxLength={1000} className="block w-full rounded-lg bg-white p-3 text-black"/></label>
 <label className="block">ข้อความให้ผู้แจ้งเห็นผ่าน QR (เว้นว่างได้)<textarea name="public" maxLength={600} placeholder="ไม่ใส่ชื่อ เบอร์โทร หรือข้อมูลส่วนบุคคล" className="block w-full rounded-lg bg-white p-3 text-black"/></label>
 </details><input className="w-full" name="photo" type="file" accept="image/*"/>
 <label className="block"><input className="mr-2 h-5 w-5" type="checkbox" name="publish" value="yes"/>ตรวจภาพแล้ว อนุญาตให้ผู้แจ้งเห็นภาพนี้</label>
 <button className="rounded-lg text-white bg-teal-700 p-3" disabled={busy}>บันทึกความคืบหน้า</button>
 </form></details>}
 <p role="status">{busy?'กำลังโหลด…':msg}</p></>
}