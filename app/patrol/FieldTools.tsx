'use client'
import {useEffect,useRef,useState} from 'react'
import Swal from 'sweetalert2'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import {active,statusText,type Mission,eventKey,permission} from '@/lib/staff/missions'
import type {Target} from '@/lib/gis/patrol-location'
import {assessment} from '@/lib/hotspot/boundary'


export type Board={uid:string;role:string;leader:string;size:number;names:string[];missions:Mission[];approved:string[]}
export const empty:Board={uid:'',role:'',leader:'',size:1,names:[],missions:[],approved:[]}
export async function missions(body?:object,query=''){
 const token=(await getBrowserSupabaseClient()?.auth.getSession())?.data.session?.access_token
 if(!token)throw Error('กรุณาเข้าสู่ระบบ')
 const res=await fetch('/api/staff/missions'+query,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store'})
 const result=await res.json()
 if(!res.ok)throw Error(result.error||'โหลดภารกิจไม่ได้')
 return result
}
export function MissionBoard({board,resume,reload}:{board:Board;resume:(m:Mission)=>void;reload:()=>void}){
 const current=board.missions.filter(active)
 const [filter,setFilter]=useState(board.role==='operator'?'mine':'open')
 const items=filter==='mine'?current.filter(m=>m.mine):filter==='open'?current:board.missions
 async function logs(id:string){
  try{
   const {data}=await missions(undefined,'?log='+id)
   await Swal.fire({title:'ลำดับการปฏิบัติงาน',text:data.map((e:{status:Mission['status'];created_at:string})=>new Date(e.created_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+' · '+statusText[e.status]).join('\n'),customClass:{htmlContainer:'whitespace-pre-line'}})
  }catch{await Swal.fire('โหลดประวัติไม่ได้')}
 }
 return <details id="mission-board" className="rounded-xl border border-slate-200 bg-white p-3">
 <summary className="cursor-pointer font-semibold text-teal-900">ติดตามภารกิจ · ค้างของฉัน {current.filter(m=>m.mine).length} · ทุกทีม {current.length}</summary>
 <div className="mt-3 text-sm">ล่าสุด {board.missions.length} ภารกิจ · จุดดาวเทียม {new Set(board.missions.filter(m=>m.event_key.startsWith('sat:')).map(m=>m.event_key)).size} · เหตุประชาชน {new Set(board.missions.filter(m=>m.event_key.startsWith('citizen:')).map(m=>m.event_key)).size} · กำลังควบคุมเพลิง {current.filter(m=>m.status==='fighting').length} ชุด</div>
 <div className="my-2 flex gap-2"><select className="min-h-11 flex-1 rounded-lg border p-2" value={filter} onChange={e=>setFilter(e.target.value)}><option value="mine">งานของฉันที่ค้าง</option><option value="open">กำลังปฏิบัติงานทุกทีม</option><option value="all">ทั้งหมด (ล่าสุด 500)</option></select><button type="button" onClick={reload}>โหลดใหม่</button></div>
 <div className="max-h-80 overflow-auto">{!items.length&&<p>ไม่มีรายการ</p>}{items.map(m=><article key={m.id} className="border-t py-2 text-sm">
 <strong>{m.area} · {statusText[m.status]}</strong><p>{m.team} · {m.source} · {new Date(m.updated_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})}</p>
 <button type="button" className="mr-4 min-h-11 underline" onClick={()=>logs(m.id)}>ดูประวัติ</button>
 {m.mine&&active(m)&&<button type="button" className="font-bold text-teal-800 underline" onClick={()=>resume(m)}>ทำงานต่อ</button>}
 </article>)}</div></details>
}
export function Claim({board,target,current,onUpdate}:{board:Board;target:Target;current?:Mission;onUpdate:(id?:string)=>Promise<void>}){
 const [busy,setBusy]=useState(false)
 const key=eventKey(target),band=assessment(target.lat,target.lng)
 const gate=permission(target,board.approved.includes(key))
 const others=board.missions.filter(m=>key&&m.event_key===key&&!m.mine)
 async function submit(action:string){
  setBusy(true)
  try{
   if(action==='coordinate'&&!(await Swal.fire({title:'ประสานพื้นที่แล้วใช่ไหม',text:'ยืนยันเพื่อให้ทีมรับภารกิจนอกเขตจุดนี้ได้',showCancelButton:true,confirmButtonText:'ประสานแล้ว',cancelButtonText:'กลับ'})).isConfirmed)return
   let r=await missions({action,key,id:current?.id})
   if(r.confirm){
    if(!(await Swal.fire({title:'มีทีมรับเหตุนี้แล้ว',text:'หากเป็นอีกชุดปฏิบัติการ ให้ยืนยันเพื่อบันทึกงานแยกทีม',showCancelButton:true,confirmButtonText:'รับงานเป็นทีมเสริม',cancelButtonText:'ยกเลิก'})).isConfirmed)return
    r=await missions({action,key,join:true})
   }
   await onUpdate(r.id)
  }catch(e){await Swal.fire('ตรวจสอบภารกิจ',(e as Error).message,'warning')}
  finally{setBusy(false)}
 }
 if(gate==='view')return <p className="font-semibold">จุดเฝ้าระวังนอกเขต · ดูข้อมูลเท่านั้น</p>
 if(gate==='coordinate')return <div>รอประสานพื้นที่ · ห่างแนวเขต {band.km.toFixed(2)} กม.
 {key&&['approver','admin'].includes(board.role)&&<button type="button" className="block min-h-11 underline" disabled={busy} onClick={()=>submit('coordinate')}>ยืนยันการประสานพื้นที่</button>}</div>
 if(!key&&!current)return null
 return <div className="space-y-2 text-sm">
 {others.length>0&&<p>ทีมอื่นที่รับเหตุนี้ {others.length} ชุด · {others.map(m=>statusText[m.status]).join(' / ')}</p>}
 {current?<><strong className="block">{statusText[current.status]} · {current.id.slice(0,8)}</strong>
 {current.status==='accepted'&&<button className="mr-2 min-h-11 rounded-lg border px-3" type="button" disabled={busy} onClick={()=>submit('checking')}>ถึงจุดตรวจ</button>}
 {['accepted','checking'].includes(current.status)&&<button className="min-h-11 rounded-lg border px-3" type="button" disabled={busy} onClick={()=>submit('fighting')}>กำลังควบคุมเพลิง</button>}</>:
 <button className="min-h-12 w-full rounded-xl bg-teal-800 font-bold text-white" type="button" disabled={busy||!board.uid} onClick={()=>submit('claim')}>{busy?'กำลังรับงาน…':'รับภารกิจ'}</button>}
 </div>
}
export function Voice({append}:{append:(s:string)=>void}){
 const [available,setAvailable]=useState(false),[listening,setListening]=useState(false)
 const rec=useRef<{abort:()=>void}|null>(null)
 useEffect(()=>{
  setAvailable(!!((window as any).SpeechRecognition||(window as any).webkitSpeechRecognition))
  return ()=>rec.current?.abort()
 },[])
 if(!available)return null
 function start(){
  if(listening){rec.current?.abort();return}
  try{
   const R=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition
   const r=new R();rec.current=r;r.lang='th-TH';r.continuous=false
   r.onresult=(e:any)=>append(e.results[0][0].transcript)
   r.onend=()=>setListening(false)
   r.onerror=(e:any)=>{setListening(false);if(e.error!=='aborted')void Swal.fire('ใช้เสียงไม่ได้','ตรวจสิทธิ์ไมโครโฟนหรือพิมพ์แทน','info')}
   r.start();setListening(true)
  }catch{setListening(false)}
 }
 return <button type="button" className="min-h-11 font-bold text-teal-800 underline" onClick={start}>{listening?'หยุดฟัง':'พูดภาษาไทยแทนการพิมพ์'}</button>
}

