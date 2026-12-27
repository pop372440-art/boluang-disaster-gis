'use client'
import {useState,useEffect,useMemo} from 'react'
import dynamic from 'next/dynamic'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import {villageContexts} from '@/lib/gis/area-context'
import {locate,villageName} from '@/lib/gis/patrol-location'
import {summarize,type Row} from '@/lib/staff/patrol-stats'
import blocks from '../../../public/geojson/block.json'
const Plot=dynamic(()=>import('./PatrolPlot'),{ssr:false})
const zones=villageContexts(blocks)
const names=zones.map(villageName)
const day=(n=0)=>new Date(Date.now()+25200000-n*86400000).toISOString().slice(0,10)
const thai=(d:string)=>new Date(d+'T12:00:00+07:00').toLocaleDateString('th-TH',{dateStyle:'medium',timeZone:'Asia/Bangkok'})
function save(table:(string|number)[][]){
 const xml='<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Patrol"><Table>'+table.map(line=>'<Row>'+line.map(v=>'<Cell><Data ss:Type="'+(typeof v==='number'?'Number':'String')+'">'+String(v).replaceAll('&','&amp;').replaceAll('<','&lt;')+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet></Workbook>'
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([xml],{type:'application/vnd.ms-excel'}));a.download='Patrol.xml';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
export default function PatrolStats(){
 const [from,F]=useState(()=>day(6)),[to,T]=useState(()=>day()),[data,D]=useState<Row[]>([]),[msg,M]=useState('กำลังตรวจสิทธิ์…'),[filters,S]=useState(['','','','']),[refresh,R]=useState(0)
 useEffect(()=>{
 let live=true
 M('กำลังตรวจสิทธิ์…');D([])
 const auth=getBrowserSupabaseClient()?.auth
 const sub=auth?.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){live=false;D([]);M('กรุณาเข้าสู่ระบบ')}})
 async function load(){
 const token=(await auth?.getSession())?.data.session?.access_token
 if(!token)throw Error('กรุณาเข้าสู่ระบบเจ้าหน้าที่')
 const res=await fetch('/api/staff/patrol/stats?from='+from+'&to='+to,{headers:{Authorization:'Bearer '+token},cache:'no-store'})
 if(!res.ok)throw Error(res.status===400?'เลือกช่วงเวลาไม่เกิน 366 วัน':res.status===409?'พบรหัสเหตุร่วมขัดกัน กรุณาตรวจทะเบียน':res.status===403?'บัญชีนี้ไม่มีสิทธิ์ดูภาพรวมทุกหมู่บ้าน':'โหลดข้อมูลไม่ได้ กรุณาลองใหม่')
 const d=await res.json()
 if(live){D(d);M('')}
 }
 load().catch(e=>{if(live)M(e.message)})
 return ()=>{live=false;sub?.data.subscription.unsubscribe()}
 },[from,to,refresh])
 const items=useMemo(()=>data.map(r=>{const z=locate(r,zones);return {...r,v:z?villageName(z):'ระบุหมู่ไม่ได้',ways:r.ways.length?r.ways:['ไม่ระบุ']}}),[data])
 const dimensions=['หมู่บ้าน','ที่มา','วิธีปฏิบัติ','ผลตรวจ','รายวัน']
 const groups=[names.concat('ระบุหมู่ไม่ได้'),[...new Set(items.map(r=>r.source))],[...new Set(items.flatMap(r=>r.ways))],[...new Set(items.map(r=>r.result))],[...new Set(items.map(r=>r.time.slice(0,10)))]]
 const match=(r:typeof items[number],i:number,v:string)=>[r.v===v,r.source===v,r.ways.includes(v),r.result===v,r.time.startsWith(v)][i]
 const rows=items.filter(r=>filters.every((v,i)=>!v||match(r,i,v)))
 const totals=Object.entries(summarize(rows))
 const charts=groups.map((g,i)=>g.map(v=>({v,n:rows.filter(r=>match(r,i,v)).length})))
 const period=thai(from)+' – '+thai(to)
 const selected=filters.filter(Boolean).join(' · ')||'ทุกหมู่บ้าน · ทุกประเภท'
 return <section className="mx-auto max-w-5xl space-y-4 p-3 text-slate-800 sm:p-6">
 <h1 className="text-2xl font-bold text-teal-950">ภารกิจลาดตระเวนไฟป่า</h1>
 <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 print:hidden">
 <div className="flex flex-wrap gap-2">{['วันนี้','7 วัน','30 วัน','ปีงบประมาณ'].map((v,i)=><button className="min-h-11 rounded-xl bg-teal-50 px-3 font-bold text-teal-900" key={v} onClick={()=>{const d=day();F(i===3?String(+d.slice(0,4)-(d.slice(5,7)<'10'?1:0))+'-10-01':day([0,6,29][i]));T(d)}}>{v}</button>)}</div>
 <div className="grid grid-cols-2 gap-3 md:grid-cols-3 [&_input]:w-full [&_select]:w-full [&_input]:min-h-11 [&_select]:min-h-11 [&_input]:rounded-lg [&_select]:rounded-lg [&_input]:border [&_select]:border">
 <label>ตั้งแต่<input type="date" value={from} onChange={e=>F(e.target.value)}/></label><label>ถึง<input type="date" value={to} onChange={e=>T(e.target.value)}/></label>
 {filters.map((v,i)=><label key={i}>{dimensions[i]}<select value={v} onChange={e=>S(filters.map((x,j)=>j===i?e.target.value:x))}><option value="">ทั้งหมด</option>{Array.from(new Set([...groups[i],v])).filter(Boolean).map(k=><option key={k}>{k}</option>)}</select></label>)}</div>
 <button className="rounded-xl bg-teal-800 px-4 py-3 text-white" onClick={()=>R(refresh+1)}>อัปเดต</button> <button className="p-2 underline" onClick={()=>S(['','','',''])}>ล้างตัวกรอง</button></div>
 {msg?<p role="status">{msg}</p>:<>
 <p>{period} · {selected}</p>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{totals.map(([k,v])=><div className="rounded-xl border border-slate-200 bg-white p-3" key={k}><div className="text-sm">{k}</div><strong className="text-2xl text-teal-900">{v}</strong></div>)}</div>
 <p className="text-sm">นับเหตุจากรหัสร่วมในผลที่กรองเท่านั้น ยอดไร่ไม่รวมเหตุไร้รหัส ยอดขัดกัน หรือไม่มีตัวเลข · เทียบจากเวลาภารกิจ ไม่ใช่เวลาแจ้งครั้งแรก · ยังไม่มีเส้นทางบินสำหรับคำนวณพื้นที่สำรวจ</p>
 <div className="flex gap-4 font-bold text-teal-800 print:hidden"><button onClick={()=>save([[period,selected],...totals,...charts.flatMap((c,i)=>c.map(x=>[dimensions[i],x.v,x.n])),['เวลาไทย','หมู่บ้าน','ที่มา','วิธี','ผล','เริ่มบิน','นาที','กลุ่มเหตุในรายงาน'],...rows.map(r=>[r.time,r.v,r.source,r.ways.join(', '),r.result,r.start,r.minutes,r.event])])}>Excel (XML)</button><button onClick={()=>window.print()}>พิมพ์ / PDF</button></div>
 {!rows.length?<p>ไม่พบภารกิจในช่วงและเงื่อนไขนี้</p>:<>
 <p>แผนที่เป้าหมาย · สีแดงพบไฟ สีฟ้าผลอื่น · แตะจุดเพื่อดูรายละเอียด</p><Plot zones={zones} rows={rows}/>
 <div className="grid gap-4 md:grid-cols-2">{charts.map((c,i)=><div key={i} className="rounded-2xl bg-white p-4"><h2 className="mb-3 font-bold">{dimensions[i]} · {i===2?'เลือกได้หลายวิธี':'จำนวนภารกิจ'}</h2>
 <div className="max-h-96 overflow-auto print:max-h-none print:overflow-visible">{c.filter(x=>!i||x.n).map(({v,n})=><div key={v} className="mb-3 break-inside-avoid text-sm"><div className="flex justify-between"><span>{i===4?thai(v):v}</span><b>{n}</b></div><div className="mt-1 h-2 rounded bg-slate-100"><div className="h-full rounded bg-teal-700 print:print-color-adjust-exact" style={{width:100*n/Math.max(1,...c.map(x=>x.n))+'%'}}/></div></div>)}</div></div>)}</div>
 </>}</>}
 </section>
}
