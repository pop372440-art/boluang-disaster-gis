import {useState,useEffect} from 'react'
import {INCIDENT_RISK_TYPES as types} from '@/lib/incident-ai'
const groups=[
 {
  "name": "สาธารณภัย",
  "ids": [
   0,
   1,
   2,
   3,
   7,
   10
  ],
  "path": "M12 3C15 8 20 10 20 15a8 8 0 1 1-16 0c0-3 2-6 4-8v5c3-2 4-6 4-9Z",
  "color": "#be123c"
 },
 {
  "name": "ถนนและสะพาน",
  "ids": [
   11,
   12,
   13,
   14,
   15
  ],
  "path": "M8 3 3 21M16 3l5 18M12 4v3m0 4v3m0 4v3",
  "color": "#b45309"
 },
 {
  "name": "ไฟฟ้าและประปา",
  "ids": [
   16,
   17,
   18,
   19
  ],
  "path": "M14 2 4 14h7l-1 8 10-12h-7Z",
  "color": "#0369a1"
 },
 {
  "name": "สิ่งแวดล้อม",
  "ids": [
   4,
   5,
   6,
   20,
   21
  ],
  "path": "M20 3C18 7 5 2 5 13a7 7 0 0 0 7 7c9 0 9-12 8-17ZM3 22l12-12",
  "color": "#047857"
 },
 {
  "name": "พื้นที่สาธารณะ",
  "ids": [
   22,
   23,
   24
  ],
  "path": "M12 2 5 12h3l-5 6h18l-5-6h3ZM12 18v4",
  "color": "#0f766e"
 },
 {
  "name": "ความปลอดภัยและอื่น ๆ",
  "ids": [
   25,
   8,
   9
  ],
  "path": "M12 2 3 6v6c0 5 6 9 9 10 3-1 9-5 9-10V6ZM12 8v5m0 3v.1",
  "color": "#6d28d9"
 }
]
const aliases:Record<string,string>={'ไฟฟ้าสาธารณะดับ':'ไฟดับ ไฟถนน ไฟทาง','ถนนชำรุด / หลุมบ่อ':'ถนนพัง ถนนเป็นหลุม','น้ำประปาไม่ไหล / น้ำขุ่น':'น้ำไม่ไหล น้ำไม่สะอาด','ท่อประปาแตกรั่ว':'น้ำรั่ว ท่อแตก','สัตว์อันตราย / สัตว์จรจัด':'งู หมา สุนัข'}
export default function TopicPicker({value,choose}:{value:string,choose:(s:string)=>void}){
 const [query,search]=useState('')
 const [group,open]=useState(-1)
 useEffect(()=>{search('');open(groups.findIndex(g=>g.ids.some(i=>types[i]===value)))},[value])
 const term=query.trim().toLowerCase()
 const ids=term?groups.flatMap(g=>g.ids.filter(i=>(g.name+' '+types[i]+' '+(aliases[types[i]]||'')).toLowerCase().includes(term))):groups[group]?.ids||[]
 return <section id="report-topic" tabIndex={-1} className="scroll-mt-24 space-y-3">
 <h2 className="text-sm font-bold text-slate-800">แจ้งเหตุหรือปัญหาเรื่องใด <span className="text-rose-600">*</span></h2>
 <input type="search" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-base" aria-label="ค้นหาประเภทปัญหา" placeholder="ค้นหา เช่น ไฟดับ ถนนพัง น้ำไม่ไหล" value={query} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}} onChange={e=>search(e.target.value)}/>
 <div className="grid grid-cols-3 gap-2">{groups.map((g,i)=><button type="button" key={g.name} aria-pressed={!term&&group===i} onClick={()=>{open(i);search('')}} className={'flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-xs font-bold '+(!term&&group===i?'border-teal-700 bg-teal-50 text-teal-900':'border-slate-200 bg-white text-slate-700')}>
 <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke={g.color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d={g.path}/></svg>{g.name}</button>)}</div>
 {value&&<p className="text-sm font-bold text-teal-800" aria-live="polite">เลือกแล้ว · {value}</p>}
 {term&&!ids.length&&<p className="text-sm">ไม่พบรายการ ลองคำอื่นหรือเลือก <button type="button" className="underline" onClick={()=>choose('อื่นๆ')}>อื่น ๆ</button></p>}
 <div className="space-y-1">{ids.map(i=><button key={i} type="button" aria-pressed={value===types[i]} onClick={()=>{choose(types[i]);search('')}} className={'block min-h-11 w-full rounded-xl px-3 py-2 text-left text-sm '+(value===types[i]?'bg-teal-800 font-bold text-white':'bg-white text-slate-800 hover:bg-teal-50')}>{value===types[i]?'✓ ':''}{types[i]}</button>)}</div>
 </section>
}
export function incidentGroup(topic:string){return groups.find(g=>g.ids.some(i=>types[i]===topic))??groups[5]}
