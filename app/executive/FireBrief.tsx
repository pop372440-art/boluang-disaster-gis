'use client'
import {useCallback,useEffect,useMemo,useState} from 'react'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import {day,states,area,type XY,type Incident,type summary} from '@/lib/fire/model'
import FireMap from './FireMap'
import './fire.css'

type Stats=ReturnType<typeof summary>&{from:string,to:string,covered:boolean,reference?:string}
export type Data={now:Stats,last:Stats,villages:(Stats&{name:string})[],rows:Incident[],backlog:Incident[],at:string,unlinked?:number,carry:number,edit:boolean,staff:boolean}
const stamp=(t:string)=>new Date(t).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'})
const date=(d:string)=>new Date(d).toLocaleDateString('th-TH',{timeZone:'Asia/Bangkok'})
const range=(s:Stats)=>date(s.from)+' – '+date(s.to)
async function request(path:string,body?:unknown){
 const token=(await getBrowserSupabaseClient()?.auth.getSession())?.data.session?.access_token
 const res=await fetch(path,{cache:'no-store',headers:token?{Authorization:'Bearer '+token}:{},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
 const result=await res.json()
 if(!res.ok)throw Error(result.error||'โหลดไม่สำเร็จ')
 return result
}
const api='/api/fire-brief'
export function Register(){
 const [open,set]=useState(false)
 return <details onToggle={e=>set(e.currentTarget.open)} className="rounded-lg bg-white text-slate-900"><summary className="cursor-pointer p-4 font-bold">ทะเบียนไฟป่า · ตรวจสอบเหตุและรับรองพื้นที่</summary>{open&&<FireBrief admin/>}</details>
}
function compare(n:Stats,p:Stats){
 if(!n.covered||!p.covered||n.pending||p.pending)return 'ยังสรุปแนวโน้มไม่ได้ · '+[!n.covered&&'รอรับรองช่วงนี้',!p.covered&&'รอรับรองปีก่อน',(n.pending+p.pending)>0&&'มีรายการรอตรวจ'].filter(Boolean).join(' · ')
 const delta=(x:number,y:number)=>x===y?'เท่าเดิม':(x>y?'เพิ่ม ':'ลด ')+Math.abs(x-y).toLocaleString('th-TH')+(y?' ('+Math.abs((x-y)*100/y).toFixed(1)+'%)':'')
 return 'เหตุ '+delta(n.fires,p.fires)+' · พื้นที่ '+(n.verified===n.fires&&p.verified===p.fires?delta(n.rai??0,p.rai??0):'รอประเมินครบ')
}
export type PanelProps={data:Data,village:string,select:(s:string)=>void,dates:(a:string,b:string)=>void,comparison:string}
export default function FireBrief({admin=false,panel:Panel}:{admin?:boolean,panel?:React.ComponentType<PanelProps>}){
 const [from,F]=useState(day()),[to,T]=useState(day()),[village,V]=useState(''),[data,D]=useState<Data>(),[err,E]=useState(''),[version,R]=useState(0),[chosen,C]=useState('')
 useEffect(()=>{
  if(!Panel)return
  const p=new URLSearchParams(location.search)
  if(p.get('from')&&p.get('to')){F(p.get('from')!);T(p.get('to')!);V(p.get('village')||'')}
 },[Panel])
 useEffect(()=>{
  if(!Panel||!data||data.now.from!==from||data.now.to!==to)return
  const url=new URL(location.href)
  url.search=new URLSearchParams({from,to,village}).toString()
  history.replaceState(history.state,'',url)
 },[Panel,from,to,village,data])
 useEffect(()=>{
  const sub=getBrowserSupabaseClient()?.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){D(undefined);R(x=>x+1)}})
  return ()=>sub?.data.subscription.unsubscribe()
 },[])
 useEffect(()=>{
  let live=true
  E('');D(undefined)
  if(!from||!to||from>to||to>day()){E('ตรวจช่วงวันที่อีกครั้ง');return}
  request(api+'?'+new URLSearchParams({from,to,village})).then(d=>{if(live)D(d)}).catch(e=>{if(live)E(e.message||'โหลดไม่ได้')})
  return ()=>{live=false}
 },[from,to,village,version])
 const counts=useMemo(()=>Object.fromEntries(data?.villages.map(v=>[v.name,v.fires])||[]),[data])
 const select=useCallback((s:string)=>{if(s in counts)V(s);else{C(s);document.getElementById('cases')?.scrollIntoView()}},[counts])
 const today=day(),year=Number(today.slice(0,4))
 function refresh(){C('');R(x=>x+1)}
 const n=data?.now,p=data?.last
 async function excel(d:Data){
  const {workbook}=await import('@/lib/fire/excel')
  const bytes=workbook([['บ่อหลวง',village||'ทั้งตำบล',stamp(d.at)],['ช่วงเวลา','ยืนยัน','รอตรวจ','รับรอง (ไร่)','ประเมิน (ไร่)','ครบ 6 ด้าน','รับรองช่วง'],
   ...[d.now,d.last].map(s=>[range(s),s.fires,s.pending,s.rai??'—',s.estimate??'—',s.complete,s.covered?'ครบ':'รอตรวจ']),[compare(d.now,d.last)],
   ['หมู่บ้าน','ยืนยัน','รอตรวจ','รับรอง (ไร่)'],...d.villages.filter(v=>!village||v.name===village).map(v=>[v.name,v.fires,v.pending,v.rai??'—']),
   ['เลขเหตุ','วันที่','พื้นที่','สถานะ','ทีม','ไร่','รับรอง','ขาด','อ้างอิง','แหล่ง','ละติจูด','ลองจิจูด'],...d.rows.map(r=>[r.id||'รอตรวจ',stamp(r.occurred_at),r.village,states[r.state],r.team,r.rai??'—',r.verified?'ใช่':'ยัง',r.missing.join(', '),r.evidence,r.keys.join(', '),r.lat,r.lng])])
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([new Uint8Array(bytes)]));a.download='BoLuang-'+from+'-'+to+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 return <section className="firebrief mx-auto max-w-7xl space-y-4 bg-slate-50 p-4 text-slate-900">
 <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold text-teal-800">ศูนย์บัญชาการไฟป่า หมอกควัน และฝุ่นละออง</p><h1 className="text-xl font-bold">สถานการณ์ไฟป่า · {village||'ตำบลบ่อหลวง'}</h1>
 {data&&<small>{range(data.now)} · อ่านทะเบียนเมื่อ {stamp(data.at)} น. · {data.staff?'เจ้าหน้าที่':'สรุปสาธารณะ'}</small>}</div>
 <div className="flex gap-2 print:hidden"><button onClick={refresh}>โหลดใหม่</button>{data&&<>{Panel?<button onClick={()=>document.getElementById('make-report')?.click()}>สร้างรายงาน A4 / PDF</button>:<button onClick={()=>window.print()}>พิมพ์ / PDF</button>}<button onClick={()=>excel(data)}>Excel</button></>}</div></header>
 <div className="flex flex-wrap gap-2 print:hidden">
 {['วันนี้','7 วัน','30 วัน','ฤดูไฟ ม.ค.–พ.ค.','ปีงบประมาณ'].map((s,i)=><button key={s} onClick={()=>{F(i===4?(year-(today.slice(5,7)<'10'?1:0))+'-10-01':i===3?year+'-01-01':day(Date.now()-[0,6,29][i]*86400000));T(i===3&&today>year+'-05-31'?year+'-05-31':today)}}>{s}</button>)}
 <input aria-label="เริ่ม" type="date" value={from} max={today} onChange={e=>F(e.target.value)}/><input aria-label="ถึง" type="date" value={to} max={today} onChange={e=>T(e.target.value)}/>
 <select aria-label="หมู่บ้าน" value={village} onChange={e=>V(e.target.value)}><option value="">ทั้ง 13 หมู่บ้าน</option>{data?.villages.map(v=><option key={v.name}>{v.name}</option>)}</select></div>
 {to===today&&<button className="print:hidden" onClick={()=>{const d=day(Date.now()-86400000);if(from>d)F(d);T(d)}}>เทียบถึงเมื่อวาน (เต็มวัน)</button>}
 {err?<p role="alert">ยังสรุปยอดไม่ได้ · {err}</p>:!data||!n||!p?<p role="status">กำลังอ่านทะเบียน…</p>:<>
 <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
 {[[ 'ไฟป่ายืนยัน',n.fires+' เหตุ','รอตรวจ '+n.pending+' รายการ'],['กำลังควบคุมไฟ',n.active+' เหตุ','มีทีมระบุ '+n.assigned+'/'+n.fires+' เหตุ'],['เสียหายรับรอง',n.rai===null?'ยังไม่มียอด':n.rai+' ไร่','ประมาณ '+(n.estimate??'—')+' ไร่ · ไม่ทราบ '+n.unknown+' เหตุ'],['หลักฐานครบ 6 ด้าน',n.fires?n.complete+'/'+n.fires+' เหตุ':'—','พื้นที่รับรอง '+n.verified+'/'+n.fires+' เหตุ']].map(([title,val,note])=><div className="box" key={title}>{title}<b className="block text-xl text-teal-800">{val}</b><small>{note}</small></div>)}</div>
 <p className="text-sm">นับตามวันที่เริ่มเหตุ เวลาไทย · จุดดาวเทียมและเบาะแสยังต้องตรวจสอบ · {to===today&&'งานค้างก่อนช่วงนี้ '+data.carry+' รายการ'} {!!data.unlinked&&<strong className="text-amber-800"> · ภารกิจลาดตระเวนที่ไม่พบรายงานต้นทาง {data.unlinked} รายการ โปรดตรวจสอบในหน้าภารกิจ (ไม่นับรวมในงานค้าง)</strong>} {!n.covered&&' · ข้อมูลยังไม่รับรองครบช่วง ยอดศูนย์อาจเกิดจากข้อมูลยังไม่เข้า'}</p>
 {Panel?<Panel data={data} village={village} select={s=>s?select(s):V('')} dates={(a,b)=>{F(a);T(b)}} comparison={compare(n,p)}/>:<div className="lggrid grid gap-4 lg:grid-cols-[3fr_2fr]"><div className="box"><b>พื้นที่เกิดเหตุ</b> · สีส้มแสดงหมู่บ้านที่มีเหตุยืนยัน
 <FireMap rows={data.rows} selection={village} counts={counts} select={select}/>
 <small>{data.staff?'จุดแดง ยืนยัน · จุดน้ำตาล รอตรวจ · กดจุดเพื่อดูหลักฐาน':'แสดงระดับหมู่บ้านเท่านั้น · เข้าระบบเจ้าหน้าที่เพื่อดูทีมและหลักฐาน'}</small></div>
 <div className="box"><h2 className="font-bold">เทียบช่วงเดียวกันปีก่อน</h2>
 {[n,p].map((s,i)=><div className="my-3" key={i}>{range(s)} · {s.fires} เหตุ · {s.rai??'—'} ไร่รับรอง
 <div className="my-1 h-2 bg-slate-100"><div className="h-full bg-teal-700" style={{width:100*s.fires/Math.max(1,n.fires,p.fires)+'%'}}/></div>{s.reference&&<small>{s.reference}</small>}</div>)}
 <p className="bg-amber-50 p-2">{compare(n,p)}</p>
 <h2 className="my-3 font-bold">พื้นที่ที่มีรายงาน</h2>
 {data.villages.filter(v=>v.fires||v.pending).sort((a,b)=>b.fires-a.fires).map(v=><button key={v.name} className="block w-full text-left" onClick={()=>V(v.name)}>{v.name} · {v.fires} เหตุ · รอตรวจ {v.pending}</button>)}
 {!n.fires&&!n.pending&&'ยังไม่มีรายการในทะเบียน'}</div></div>}
 {!data.staff&&<a className="block font-bold text-teal-800 underline print:hidden" href="/admin">เข้าสู่ระบบเจ้าหน้าที่</a>}
 {data.staff&&<div id="cases" className="space-y-2"><h2 className="font-bold">เหตุและหลักฐาน · {data.rows.length} รายการ</h2>
 {[...data.rows,...data.backlog].map(r=><details className="box" key={r.keys[0]} open={chosen===r.keys[0]}><summary className="cursor-pointer">{data.backlog.includes(r)&&'ค้างเดิม · '}<b>{r.village} · {states[r.state]}</b> · {stamp(r.occurred_at)} · {r.team||'ยังไม่ระบุทีม'} · {r.rai??'—'} ไร่ {r.verified?'รับรอง':'ประมาณ'} · ครบ {6-r.missing.length}/6</summary>
 <Review row={r} rows={data.rows} edit={data.edit} refresh={refresh}/></details>)}</div>}
 {admin&&data.edit&&!village&&to<today&&<Coverage from={from} to={to} refresh={refresh}/>}
 </>}
 </section>
}
function Coverage({from,to,refresh}:{from:string,to:string,refresh:()=>void}){
 const [error,set]=useState('')
 return <details className="box print:hidden"><summary>รับรองความครบถ้วนทั้งตำบลสำหรับช่วงที่เลือก</summary>
 <form onSubmit={async e=>{e.preventDefault();try{await request(api,{coverage:true,from,to,evidence:new FormData(e.currentTarget).get('ref')});refresh()}catch{set('บันทึกไม่สำเร็จ')}}}>
 <label><input type="checkbox" required/> ตรวจเทียบทะเบียนต้นทางครบ 13 หมู่บ้าน นับเหตุด้วยเกณฑ์เดียวกัน และตรวจเหตุซ้ำแล้ว</label>
 <input name="ref" placeholder="เลขรายงานอ้างอิง" required/><button>รับรองช่วงวันที่</button>{error}</form></details>
}
function Review({row:r,rows,edit,refresh}:{row:Incident,rows:Incident[],edit:boolean,refresh:()=>void}){
 const [shape,S]=useState<XY[]>(r.shape||[]),[draw,A]=useState(false),[error,E]=useState(''),[photo,P]=useState(''),[busy,B]=useState(false),[history,H]=useState<Incident[]>([])
 const append=useCallback((p:XY)=>S(old=>[...old,p]),[])
 const single=useMemo(()=>[r],[r]),empty=useMemo(()=>({}),[])
 return <div className="mt-3 space-y-2 break-words text-sm">
 <p>{r.id} · {r.lat}, {r.lng} · {r.land} {r.cause} · {r.evidence} {r.revised&&'ตรวจโดย '+r.reviewer+' '+stamp(r.revised)}</p>
 {r.missing.length>0&&<p className="text-amber-800">ขาด {r.missing.join(' · ')}</p>}
 {r.inputs.map((v,i)=><p key={i}>{stamp(v.at_time)} · {v.kind} · {v.detail} · {v.key} {v.estimate!=null&&v.estimate+' ไร่'} {v.photo_id&&<button onClick={()=>request('/api/staff/patrol?photo='+v.photo_id).then(d=>P(d.photo)).catch(()=>E('เปิดภาพไม่ได้'))}>ดูภาพ</button>}</p>)}
 {photo&&<div style={{background:'center/contain no-repeat url(data:image/jpeg;base64,'+photo+')',height:320}} role="img" aria-label="ภาพจากทีมลาดตระเวน"/>}
 {r.id&&<button onClick={()=>request(api+'?history='+r.id).then(d=>H(d.map((v:{snapshot:Incident})=>v.snapshot))).catch(()=>E('อ่านประวัติไม่ได้'))}>ประวัติแก้ไข</button>}
 {history.map(h=><p key={h.revision}>ครั้งที่ {h.revision} · {stamp(h.revised!)} · {states[h.state]} · {h.rai??'—'} ไร่ · {h.evidence}</p>)}
 {edit&&<form className="space-y-3 print:hidden" onSubmit={async e=>{
  e.preventDefault()
  const f=new FormData(e.currentTarget)
  B(true);E('')
  try{await request(api,{...Object.fromEntries(f),id:r.id,key:r.keys[0],revision:r.revision,shape,verified:f.has('verified'),add:f.getAll('add')});refresh()}catch(e){E((e as Error).message)}finally{B(false)}
 }}>
 <div className="flex flex-wrap gap-2"><select aria-label="สถานะเหตุ" name="state" defaultValue={r.state} required>{Object.entries(states).map(([k,s])=><option key={k} value={k==='pending'?'':k}>{s}</option>)}</select>
 <input name="team" placeholder="ชุดรับผิดชอบ" defaultValue={r.team}/><input name="land" placeholder="ประเภทพื้นที่" defaultValue={r.land}/><input name="cause" placeholder="สาเหตุ (ถ้าทราบ)" defaultValue={r.cause}/>
 <input name="evidence" placeholder="หลักฐาน / เลขรายงาน *" required defaultValue={r.evidence}/>
 <label>เสียหาย (ไร่) {shape.length?area(shape)??'ตรวจเส้นรอบรูป':<input name="rai" type="number" min="0" step="0.01" defaultValue={r.shape?'':r.rai??''} placeholder="ยังไม่ประเมิน"/>}</label>
 <button type="button" onClick={()=>A(!draw)}>{draw?'ซ่อนแผนที่':'วาดพื้นที่'}</button></div>
 {draw&&<><FireMap rows={single} counts={empty} selection="" select={AFalse} draw={r} points={shape} append={append}/>
 <p>แตะตามขอบพื้นที่อย่างน้อย 3 จุด · คำนวณโดยประมาณ <button type="button" onClick={()=>S(shape.slice(0,-1))}>ย้อนจุด</button> <button type="button" onClick={()=>S([])}>ล้างแนว</button></p></>}
 <details><summary>เชื่อมรายการที่ตรวจแล้วว่าเป็นเหตุเดียวกัน</summary>
 {rows.filter(x=>!x.id&&x!==r).map(x=><label className="block" key={x.keys[0]}><input type="checkbox" name="add" value={x.keys[0]}/> {x.village} {stamp(x.occurred_at)} · {x.keys[0]} · {x.lat}, {x.lng}</label>)}</details>
 <label><input type="checkbox" name="verified" defaultChecked={r.verified}/> ตรวจหลักฐานและรับรองพื้นที่แล้ว (ตรวจไม่ให้ซ้ำกับเหตุอื่น)</label>
 <button disabled={busy}>บันทึกผลตรวจ</button></form>}
 {error&&<p role="alert">{error}</p>}</div>
}
function AFalse(){return undefined}
