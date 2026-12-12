'use client'
import {useState,useEffect} from 'react'
import Swal from 'sweetalert2'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import {headers,record,thaiTime,excelDate,excelTime,feedTarget,maxAge,type Saved} from '@/lib/hotspot/record'
import type {VillageContext} from '@/lib/gis/area-context'
import {targetOf,type Target} from '@/lib/gis/patrol-location'

async function request(body?:unknown){
 const token=(await getBrowserSupabaseClient()?.auth.getSession())?.data.session?.access_token
 if(!token)throw Error('กรุณาเข้าสู่ระบบใหม่')
 const res=await fetch('/api/staff/hotspots'+(body?'':location.search),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:body?JSON.stringify(body):undefined})
 const data=await res.json()
 if(!res.ok)throw Error(data.error||'เปิดทะเบียนไม่ได้')
 return data
}
export default function Satellite({zones,choose,selected,refresh,busy}:{zones:VillageContext[];choose:(p:Target)=>void;selected:Target|null;refresh:number;busy:boolean}){
 const [rows,setRows]=useState<string[][]>([]),[history,setHistory]=useState<Saved[]>([]),[working,setWorking]=useState(false)
 const [note,setNote]=useState(''),[revision,setRevision]=useState(0)
 useEffect(()=>{
  let alive=true
  request().then(({data,monitor})=>{
   if(!alive)return
   setHistory(data)
   setNote(monitor?.checked_at?'ตรวจล่าสุด '+thaiTime(Date.parse(monitor.checked_at)).replace('T',' ')+' · '+(monitor.state==='ready'?'พร้อมใช้':monitor.state?.includes('pending')?'LINE ค้างส่ง':'ข้อมูลไม่ครบ'):'รอตรวจรอบแรก')
   const id=new URLSearchParams(location.search).get('hotspot')
   if(id&&!selected){
    const p=data.find((x:Saved)=>x.id===id&&x.village)
    if(p){
     const t=targetOf(feedTarget(p),true)
     if(t)choose(t)
    }
    if(p)window.history.replaceState(null,'','/patrol')
    else setNote('ไม่พบจุดในลิงก์ กรุณาตรวจสอบทะเบียน')
   }
  }).catch(()=>{if(alive)setNote('โหลดทะเบียนไม่ได้ ลองโหลดเหตุใหม่')})
  return ()=>{alive=false}
 },[revision,refresh])
 const checked=rows.map(row=>{
  try{return {data:record(row,zones),error:''}}catch(e){return {data:null,error:(e as Error).message}}
 })
 const count=checked.filter(r=>r.data?.eligible).length
 const watch=checked.filter(r=>r.data?.staff_watch).length
 async function save(){
  setWorking(true)
  try{
   const confirm=await Swal.fire({title:'ตรวจจุดความร้อน',text:'บันทึก '+rows.length+' จุด · แจ้งสิงห์ไฟบ่อหลวงสูงสุด '+count+' จุด · แจ้งเฉพาะเจ้าหน้าที่นอกเขตสูงสุด '+watch+' จุด พร้อมลิงก์ดาวน์โหลดสาธารณะ ตรวจสอบข้อมูลก่อนยืนยัน',showCancelButton:true,confirmButtonText:count+watch?'บันทึกและแจ้ง LINE':'เก็บอ้างอิงเท่านั้น',cancelButtonText:'กลับไปตรวจ'})
   if(!confirm.isConfirmed)return
   const result=await request({rows,confirmed:count,watch})
   setRows([]);setRevision(n=>n+1)
   await Swal.fire({icon:result.pending?'warning':'success',title:'ผลบันทึกจุดความร้อน',text:'เพิ่ม '+result.saved+' · ซ้ำ '+result.duplicates+' · LINE รับแล้ว '+result.sent+' · รอส่ง '+result.pending})
  }catch(e){await Swal.fire('ตรวจสอบทะเบียนก่อนลองใหม่',(e as Error).message,'warning')}
  finally{setWorking(false)}
 }
 const locked=busy||working
 return <fieldset disabled={locked} className="min-w-0 space-y-3 rounded-xl border border-orange-200 bg-white p-3 text-sm">
 <legend className="font-bold text-orange-900">แจ้งจุดความร้อนก่อนออกตรวจ</legend>
 <p>จุดใหม่อายุไม่เกิน 6 ชม. ในเขตแจ้งสิงห์ไฟบ่อหลวง นอกเขตไม่เกิน 5 กม. แจ้งเฉพาะเจ้าหน้าที่ · {note}</p>
 <div className="flex gap-2">
 <label className="flex-1 cursor-pointer rounded-lg bg-orange-800 p-3 text-center font-bold text-white">นำเข้า Excel<input type="file" accept=".xlsx" className="sr-only" onChange={async e=>{
  const file=e.target.files?.[0];e.target.value=''
  if(!file)return
  setWorking(true)
  try{
   const data=await (await import('@/lib/hotspot/files')).readWorkbook(file)
   for(const row of data){row[1]=excelDate(row[1]);row[2]=excelTime(row[2])}
   setRows(data)
  }catch{await Swal.fire('อ่าน Excel ไม่ได้','ใช้ไฟล์ .xlsx ชีตแรก 20 คอลัมน์ตามตัวอย่าง ไม่เกิน 2 MB และ 100 จุด','error')}
  finally{setWorking(false)}
 }}/></label>
 <button type="button" className="rounded-lg border px-3 font-bold" onClick={()=>{
  const row=headers.map(()=>'')
  row[3]=selected?.lat.toString()||'';row[4]=selected?.lng.toString()||''
  setRows([row])
 }}>กรอกเองจากหมุด</button></div>
 {rows.map((row,i)=><details key={i} open={rows.length===1} className="rounded-lg bg-orange-50 p-2">
 <summary className="cursor-pointer font-semibold">{row[0]||'จุด '+(i+1)} · {checked[i].error||(checked[i].data?.staff_watch?'นอกเขต · แจ้งเจ้าหน้าที่':checked[i].data?.eligible?checked[i].data?.village+' · ส่ง LINE':checked[i].data?.village?'จุดเก่า · เก็บอ้างอิง':'นอกเขตหรือเขตไม่ชัด · เก็บอ้างอิง')}</summary>
 {headers.map((h,j)=><label key={j} className="my-2 block">{h}
 <input className="block min-h-10 w-full min-w-0 rounded border bg-white px-2" type={j===1?'date':j===2?'time':'text'} readOnly={j===19} value={j===19?(checked[i].data?.cells[19]||''):row[j]} placeholder={j===5||j===6?'คำนวณจากพิกัด':checked[i].data?.cells[j]||''} onChange={e=>setRows(rows.map((r,k)=>k!==i?r:r.map((v,l)=>l===j?e.target.value:v)))}/></label>)}
 <button type="button" onClick={()=>setRows(rows.filter((_,k)=>i!==k))}>นำจุดนี้ออก</button></details>)}
 {rows.length>0&&<div className="space-y-2"><p>ตรวจเวลาไทยและพิกัด · ข้อมูลทั้ง 20 ช่องเปิดผ่านลิงก์ได้ ห้ามใส่ข้อมูลส่วนบุคคล</p>
 <button type="button" disabled={checked.some(r=>r.error)||count+watch>10} onClick={save} className="w-full rounded-lg bg-teal-800 p-3 font-bold text-white disabled:opacity-50">{count+watch>10?'แยกส่งไม่เกิน 10 จุดต่อครั้ง':'ตรวจและบันทึก '+rows.length+' จุด'}</button>
 <button type="button" onClick={()=>setRows([])}>ยกเลิก</button></div>}
 <details open={history.some(p=>p.village&&Date.parse(p.observed_at)>Date.now()-maxAge)}>
 <summary className="cursor-pointer font-bold">ทะเบียนดาวเทียม · ล่าสุด {history.length} จุด</summary>
 <div className="max-h-64 overflow-auto">{history.map(p=><article key={p.id} className="space-y-1 border-t py-3">
 <strong>{p.cells[7]} {p.cells[0]} · {p.village||p.cells[8]} · {p.cells[1]} {p.cells[2]}</strong>
 <p>{p.sent_at?'LINE รับแล้ว':!p.eligible&&!p.staff_watch?'อ้างอิงเท่านั้น':Date.parse(p.observed_at)<Date.now()-maxAge?'หมดช่วงแจ้งเตือน':'รอยืนยันการส่ง'}</p>
 <div className="flex flex-wrap gap-3 text-teal-800 underline">{p.village&&<button type="button" onClick={()=>{const t=targetOf(feedTarget(p),true);if(t)choose(t)}}>ใช้จุดนี้</button>}
 <a href={p.cells[19]} target="_blank" rel="noreferrer">แผนที่</a>{['xlsx','kml'].map(f=><a key={f} href={'/api/fire/hotspot?id='+p.id+'&format='+f}>{f.toUpperCase()}</a>)}</div>
 </article>)}</div></details></fieldset>
}
