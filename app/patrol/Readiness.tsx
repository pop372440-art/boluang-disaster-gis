'use client'
import {useEffect,useState} from 'react'

const steps=[
 ['จุดปฏิบัติงาน','lat','lng'],
 ['พื้นที่','area','tambon','district','province','region'],
 ['ชุดปฏิบัติการ','time','leader','team_size'],
 ['ภาพถ่าย','camera'],
 ['ผลการตรวจ','result'],
 ['อุปสรรค','obstacles'],
] as const

export function jumpTo(name:string){
 const el=document.getElementById(name)??document.querySelector<HTMLElement>('#patrol-form [name="'+name+'"]')
 if(!el)return
 let d=el.closest('details');while(d){d.open=true;d=d.parentElement?.closest('details')??null}
 el.scrollIntoView({block:'center',behavior:'instant'})
 el.focus({preventScroll:true})
}

export default function Readiness({photo,busy,revision,blocked,offline}:{blocked:boolean;offline:boolean;photo:boolean;busy:boolean;revision:string}){
 const [missing,setMissing]=useState<string[]>(()=>steps.map(s=>s[1]))
 useEffect(()=>{
  const f=document.getElementById('patrol-form') as HTMLFormElement
  function update(){
   setMissing(steps.map(([_,...names])=>names.find(k=>{
    if(k==='camera')return !photo
    const el=f.elements.namedItem(k) as HTMLInputElement
    return !el?.value.trim()||!el.validity.valid
   })??''))
  }
  update()
  f.addEventListener('input',update)
  f.addEventListener('change',update)
  return ()=>{f.removeEventListener('input',update);f.removeEventListener('change',update)}
 },[photo,revision])
 const next=missing.findIndex(Boolean)
 const count=missing.filter(v=>!v).length
 function go(i:number){
  jumpTo(i===0?'position-panel':missing[i]||steps[i][1])
 }
 return <>
 <details className="rounded-xl border border-slate-200 bg-white px-3 py-2">
 <summary className="cursor-pointer text-sm font-bold">ความพร้อมก่อนส่ง · <span aria-live="polite" className="text-teal-800">{count} / {steps.length} · ดูรายการ</span></summary>
 <div className="my-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-gradient-to-r from-indigo-500 to-teal-500 transition-all" style={{width:count/steps.length*100+'%'}}/></div>
 <div className="grid grid-cols-3 gap-1.5">{steps.map(([title],i)=>
 <button type="button" key={title} onClick={()=>go(i)} className={'min-h-10 rounded-lg border px-1 py-1 text-xs font-semibold '+(missing[i]?'border-slate-200 text-slate-700':'border-teal-200 bg-teal-50 text-teal-900')}>{missing[i]?i+1+'. ':'✓ '}{title}</button>)}</div>
 </details>
 <div className="patrol-footer fixed inset-x-0 bottom-0 z-[900] border-t border-slate-200 bg-white px-3 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_#0f172a12]">
 <div className="mx-auto flex max-w-6xl items-center gap-3">
 <div className="shrink-0 text-sm font-semibold text-slate-700">{count}/{steps.length} รายการ</div>
 {blocked?<button type="button" className="min-h-12 flex-1 rounded-xl bg-amber-400 font-bold text-amber-950" onClick={()=>go(0)}>ตรวจสิทธิ์และรับภารกิจก่อนส่ง</button>:next>=0?<button disabled={busy} type="button" onClick={()=>go(next)} className="min-h-12 flex-1 rounded-xl bg-amber-400 px-2 text-base font-bold text-amber-950">กรอกต่อ · {steps[next][0]} →</button>:
 <button type="submit" form="patrol-form" disabled={busy} className="min-h-12 flex-1 rounded-xl bg-teal-700 px-2 text-sm font-bold text-white disabled:opacity-60">{busy?'กำลังบันทึกและส่ง…':offline?'เก็บรอส่ง LINE เมื่อออนไลน์':'บันทึกและส่งภาพพร้อมรายงาน LINE 2 กลุ่ม'}</button>}
 </div></div>
 </>
}
