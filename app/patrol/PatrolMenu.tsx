'use client'
import {useEffect,useRef} from 'react'
import {jumpTo} from './Readiness'
import {Prepared} from './device'

type Props={field:boolean;offline:boolean;busy:boolean;count:number;status:string;overview:()=>void;leave:(staff:boolean)=>void}
export default function PatrolMenu({field,offline,busy,count,status,overview,leave}:Props){
 const menu=useRef<HTMLDetailsElement>(null)
 useEffect(()=>{
  function outside(e:Event){if(menu.current&&!menu.current.contains(e.target as Node))menu.current.open=false}
  function escape(e:KeyboardEvent){if(e.key==='Escape'&&menu.current?.open){menu.current.open=false;menu.current.querySelector('summary')?.focus()}}
  document.addEventListener('pointerdown',outside)
  document.addEventListener('keydown',escape)
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}
 },[])
 function go(id:string){
  if(id==='mission-board')document.querySelector<HTMLDetailsElement>('#mission-board')!.open=true
  jumpTo(id)
 }
 return <header className="border-b border-slate-200 bg-white">
 <div className="flex items-center justify-between gap-2">
 <div className="min-w-0"><strong className="text-teal-900">ลาดตระเวนไฟป่า</strong>
 {status&&<p role="status" className={'text-xs '+(status.includes('ไม่ได้')?'text-rose-800':'text-slate-600')}>{status}</p>}</div>
 <span className={'ml-auto text-sm font-bold '+(offline?'text-amber-800':'text-teal-800')}>{offline?'ออฟไลน์':'ออนไลน์'}</span>
 <details ref={menu} className="relative">
 <summary aria-label="เมนูลาดตระเวน" className="grid size-11 cursor-pointer list-none place-items-center rounded-lg border border-slate-300 text-xl">☰</summary>
 <nav aria-label="เมนูลาดตระเวน" onClick={e=>{if((e.target as Element).closest('button')&&menu.current)menu.current.open=false}}
 className="absolute right-0 top-12 grid max-h-[70dvh] w-64 max-w-[88vw] divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-200 bg-white p-2 font-semibold shadow-xl [&_button]:min-h-12 [&_button]:px-3 [&_button]:text-left [&_button:hover]:bg-teal-50">
 <button onClick={overview}>ดูแผนที่บ่อหลวง</button>
 <button onClick={()=>go('mission-board')}>ติดตามภารกิจ</button>
 <button onClick={()=>go('history')}>ประวัติภารกิจ</button>
 <button onClick={()=>go('local-jobs')}>รายการที่ยังไม่ได้ส่ง ({count})</button>
 {!field&&<button disabled={busy} onClick={()=>leave(true)}>ระบบเจ้าหน้าที่</button>}
 <button disabled={busy} className="text-rose-800" onClick={()=>leave(false)}>ออกจากโหมดลาดตระเวน</button>
 </nav></details></div>
 {field&&<aside className="px-4 pb-1 text-slate-600"><Prepared/></aside>}
 </header>
}
