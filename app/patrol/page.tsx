'use client'
import {useEffect,useState,useRef} from 'react'
import './patrol.css'
import PatrolMenu from "./PatrolMenu"
import Operation from './Operation'
import {initial,parseOp} from '@/lib/staff/operation'
import {useDraft} from "./useDraft"
import {Activation,device,fieldHeaders,fieldData,saved,remember} from './device'
import {assessment} from '@/lib/hotspot/boundary'
import {MissionBoard,Voice,empty,missions,type Board} from './FieldTools'
import {jobs,toForm,type LocalJob} from './storage'
import {active,eventKey,permission,type Mission} from '@/lib/staff/missions'
import Readiness,{jumpTo} from './Readiness'
import LocationPanel,{villages} from './LocationPanel'
import {targetOf,locate,utm,villageName,type Target} from '@/lib/gis/patrol-location'
import Link from 'next/link'
import Swal from 'sweetalert2'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import {groups,fields,type Patrol} from '@/lib/staff/patrol'

const api=async(method='GET',body?:BodyInit,query='')=>{
 const d=device()
 const uid=d?.id||(await getBrowserSupabaseClient()?.auth.getSession())?.data.session?.user.id
 if(body instanceof FormData&&body.get('account')!==uid)throw Error('บัญชีไม่ตรงกับผู้บันทึก')
 return fieldData(await fetch('/api/staff/patrol'+query,{method,body,headers:await fieldHeaders(),cache:'no-store'}))
}
const loadReports=async()=> (await api('GET',undefined,'?mode=targets')).targets
const notice=(e:unknown)=>Swal.fire({icon:'error',title:'ตรวจสอบรายการ',text:e instanceof Error?e.message:'กรุณาลองอีกครั้ง'})
const btn='inline-flex min-h-11 items-center justify-center rounded-xl border border-teal-700 px-4 py-2 font-semibold text-teal-900 hover:bg-teal-50 disabled:opacity-60'
const now=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,16)
async function compose(files:File[],max=1440,quality=0.88){
 const canvas=document.createElement('canvas')
 const ctx=canvas.getContext('2d')
 if(!ctx)throw Error('อุปกรณ์นี้ไม่รองรับการรวมภาพ')
 for(const [i,file] of files.entries()){
  const img=await createImageBitmap(file)
  try{
   if(!i){
    const ratio=Math.min(1,max/Math.max(img.width,img.height))
    canvas.width=files.length===1?Math.round(img.width*ratio):1440
    canvas.height=files.length===1?Math.round(img.height*ratio):1440
    ctx.fillStyle='#f1f5f9'
    ctx.fillRect(0,0,canvas.width,canvas.height)
   }
   const n=files.length
   const top=n===2?716:n===3?880:984
   const width=i?(1440-8*(n-2))/(n-1):canvas.width
   const height=n===1?canvas.height:i?1440-top-8:top
   const left=i?(i-1)*(width+8):0
   const y=i?top+8:0
   const scale=Math.min(width/img.width,height/img.height)
   const w=img.width*scale,h=img.height*scale
   ctx.drawImage(img,left+(width-w)/2,y+(height-h)/2,w,h)
  }finally{img.close()}
 }
 return new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('ย่อภาพไม่ได้')),'image/jpeg',quality))
}
export default function PatrolPage(){
 const [field,setField]=useState(false)
 const [board,setBoard]=useState<Board>(empty),[local,setLocal]=useState<LocalJob[]>([])
 const [teamMoo,setMoo]=useState(1),[members,setMembers]=useState<{id:string;label:string}[]>([]),[picked,setPicked]=useState<string[]>([])
 const [begin,setBegin]=useState(''),[finish,setFinish]=useState(''),[rosterNote,setRosterNote]=useState('')
 const [leader,setLeader]=useState(''),[size,setSize]=useState('1')
 const [offline,setOffline]=useState(false),[syncNote,setSyncNote]=useState('')
 const [resumeId,setResumeId]=useState(''),[draftId,setDraftId]=useState('')
 const syncing=useRef(false)
 const [samples,setSamples]=useState<Patrol[]>([])
 const [list,setList]=useState<Patrol[]>([]),[role,setRole]=useState(''),[msg,setMsg]=useState('กำลังตรวจสอบสิทธิ์…')
 const [offset,setOffset]=useState(0),[count,setCount]=useState(0),[busy,setBusy]=useState(false)
 const [lat,setLat]=useState(''),[lng,setLng]=useState(''),[time,setTime]=useState('')
 const [latest,setLatest]=useState<Patrol|null>(null)
 const lastRequest=useRef('')
 async function reveal(id:string){
  lastRequest.current=id
  setLatest(null)
  try{
   const d=await api('GET',undefined,'?record='+encodeURIComponent(id))
   if(lastRequest.current!==id)return
   const p:Patrol=d.data?.[0]
   if(p?.id!==id||!assessment(p.lat,p.lng).inside)throw Error()
   setLatest(p)
  }catch{if(lastRequest.current===id)setSyncNote('บันทึกแล้ว แต่เปิดหมุดไม่ได้ กรุณาตรวจประวัติภารกิจ')}
 }
 const [today,setToday]=useState<number|null>(null)
 async function load(n:number){
  try{const d=await api('GET',undefined,'?offset='+n);setToday(d.today??null);setList(d.data);setRole(d.role);setCount(d.count);setOffset(n);setMsg('')}
  catch(e){if(device()){setSyncNote('โหลดประวัติไม่ได้ · ใช้ข้อมูลบนเครื่อง');return}setRole('');lastRequest.current='';setLatest(null);setList([]);setMsg(e instanceof Error?e.message:'โหลดข้อมูลไม่ได้')}
 }
 useEffect(()=>{
  setTime(now())
  const d=device()
  if(d){
   setField(true);setRole('operator');setMsg('')
   const prev=saved<Board>('board')
   const init=prev?.uid===d.id?prev:{...empty,uid:d.id,device:true,role:'operator',leader:d.leader}
   setBoard(init);setLeader(init.leader);setSize(String(init.size))
   if(navigator.onLine)void load(0)
   return
  }
  void load(0)
  const sub=getBrowserSupabaseClient()?.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){lastRequest.current='';setLatest(null);setList([]);setRole('');setBoard(empty);setLeader('');setSize('1');setLocal([]);setDraftId('');setEdited(false);setOp(initial());setSelected(null);setResult('');setObstacles('');setPhotos([]);setPrevious([]);submission.current='';setMsg('กรุณาเข้าสู่ระบบเจ้าหน้าที่');Swal.close()}})
  return ()=>sub?.data.subscription.unsubscribe()
 },[])
 useEffect(()=>{
  if(!role||device())return
  let timer:number
  const reset=()=>{clearTimeout(timer);timer=window.setTimeout(()=>{void getBrowserSupabaseClient()?.auth.signOut().finally(()=>window.location.replace('/patrol'))},1800000)}
  const events=['pointerdown','keydown','scroll']
  reset();events.forEach(k=>window.addEventListener(k,reset))
  return ()=>{clearTimeout(timer);events.forEach(k=>window.removeEventListener(k,reset))}
 },[role])
 const submission=useRef('')
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null)
 const [areaOverride,setAreaOverride]=useState<string|null>(null)
 const [damage,setDamage]=useState('')
 const [result,setResult]=useState(''),[obstacles,setObstacles]=useState('')
 const [attempted,setAttempted]=useState(false)
 const [submitting,setSubmitting]=useState(false)
 const sending=useRef(false)
 function addFiles(input:HTMLInputElement){
  const added=Array.from(input.files??[])
  input.value=''
  if(!added.length)return
  if(added.some(f=>!/^image\/(jpeg|png|webp)$/i.test(f.type)||!f.size||f.size>10*1024*1024)){
   void notice(Error('ใช้ภาพ ภาพแรกเป็นภาพหลัก · JPG, PNG, WebP ไม่เกิน 10 MB/ภาพ'));return
  }
  choose([...photos,...added])
 }
 const [photos,setPhotos]=useState<File[]>([])
 const [previous,setPrevious]=useState<File[]>([])
 const [preview,setPreview]=useState<{blob:Blob,url:string}|null>(null)
 useEffect(()=>{
  let cancelled=false,url=''
  setPreview(null)
  if(photos.length)void compose(photos).then(blob=>{
   if(cancelled)return
   url=URL.createObjectURL(blob)
   setPreview({blob,url})
  }).catch(()=>{if(!cancelled){setPhotos(previous);setPrevious([]);void notice(Error('อ่านภาพไม่ได้ กรุณาใช้ JPG, PNG หรือ WebP'))}})
  return ()=>{cancelled=true;if(url)URL.revokeObjectURL(url)}
 },[photos])
 function choose(next:File[]){
  if(next.length>5){void notice(Error('แนบได้สูงสุด 5 ภาพ กรุณาเลือกใหม่'));return}
  setPrevious(photos);setPreview(null);setPhotos(next)
 }
 async function feedback(d:{fire:string;village:string},id:string){
  const ok=d.fire==='รับแล้ว'&&d.village==='รับแล้ว'
  await Swal.fire({title:ok?'บันทึกแล้ว · LINE รับครบ 2 กลุ่ม':'บันทึกแล้ว · ตรวจสถานะ LINE',icon:ok?'success':'warning',text:'บันทึกฐานข้อมูลแล้ว ไม่ต้องส่งซ้ำ\nGoogle Drive — ยังไม่ยืนยันการสำรอง\nเลขภารกิจ '+id.slice(0,12).toUpperCase()+'\n'+groups.fire+' — '+d.fire+'\n'+groups.village+' — '+d.village,customClass:{htmlContainer:'whitespace-pre-line'},confirmButtonText:'ปิด'})
 }
 async function update(id?:string){
  const fresh:Board=await missions()
  setBoard(fresh);if(fresh.device)remember('board',fresh)
  if(id)setResumeId(id)
 }
 useEffect(()=>{
  if(!role)return
  let live=true
  const refresh=async(initial=false)=>{
   try{
    const fresh:Board=await missions()
    if(!live)return
    setBoard(fresh);if(fresh.device)remember('board',fresh)
    if(initial&&!submission.current){setLeader(v=>v||fresh.leader);setSize(String(fresh.size))}
   }catch{if(live)setSyncNote('โหลดทะเบียนไม่ได้ กรุณาลองโหลดใหม่')}
  }
  if(navigator.onLine)void refresh(true)
  const reconnect=()=>{void refresh();void load(0)}
  window.addEventListener('online',reconnect)
  const timer=setInterval(()=>{if(navigator.onLine)void refresh()},60000)
  return ()=>{live=false;clearInterval(timer);window.removeEventListener('online',reconnect)}
 },[role])
 async function submitJob(job:LocalJob){
  const form=toForm(job)
  if(job.files && job.files.length>1){
   const budget=Math.min(690000,Math.floor((4050000-(job.photo?.size??0))/job.files.length))
   for(const file of job.files){
    let image=await compose([file],1440,0.84)
    for(const size of [1200,960,720,480])if(image.size>budget)image=await compose([file],size,0.74)
    if(image.size>budget)throw Error('ภาพรวมมีขนาดใหญ่เกินไป กรุณาลดจำนวนภาพ')
    form.append('evidence',image,'image.jpg')
   }
  }
  if(device()&&job.values.event&&!job.mission){
   const body={action:'claim',key:job.values.event}
   let claim=await missions(body)
   if(claim.confirm){
    if(!(await Swal.fire({title:'มีทีมรับเหตุนี้แล้ว',text:job.values.area,showCancelButton:true,confirmButtonText:'ส่งเป็นทีมเสริม',cancelButtonText:'เก็บเป็นร่าง'})).isConfirmed)return null
    claim=await missions({...body,join:true})
   }
   form.set('mission',claim.id)
   job.mission=claim.id;job.values.mission=claim.id
   if(job.queued)await jobs(job.uid,job)
  }
  let d=await api('POST',form)
  if(d.duplicate){
   const m=d.duplicate
   const answer=await Swal.fire({title:'พบรายงานใกล้กัน',text:m.area+' · '+new Date(m.when).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+' · '+m.distance+' เมตร · '+m.result,showCancelButton:true,confirmButtonText:'ยืนยันเป็นอีกภารกิจ',cancelButtonText:'กลับไปตรวจสอบ'})
   if(!answer.isConfirmed)return null
   form.set('confirmed','yes');d=await api('POST',form)
  }
  return d
 }
 async function sync(uid:string){
  if(!uid||syncing.current||sending.current)return
  syncing.current=true
  try{
   const items=await jobs(uid);setLocal(items)
   if(!navigator.onLine)return
   for(const item of items.filter(i=>i.queued)){
    let d
    try{d=await submitJob(item)}catch(e){
     if(e instanceof TypeError)throw e
     setLocal(await jobs(uid,{...item,queued:false}))
     await notice(e);continue
    }
    if(!d){setLocal(await jobs(uid,{...item,queued:false}));setSyncNote('เก็บรายการที่อาจซ้ำเป็นร่างแล้ว');continue}
    setLocal(await jobs(uid,item.id))
    setSyncNote('บันทึกรายการค้างแล้ว · สิงห์ไฟ '+d.fire+' · กำนันผู้ใหญ่บ้าน '+d.village)
    await Promise.allSettled([reveal(item.id),load(0),update()])
   }
  }catch{setSyncNote('ตรวจรายการในเครื่อง · หากยังส่งไม่สำเร็จให้ลองอีกครั้ง')}
  finally{syncing.current=false}
 }
 useEffect(()=>{
  const check=()=>{setOffline(!navigator.onLine);void sync(board.uid)}
  check();window.addEventListener('online',check);window.addEventListener('offline',check)
  const retry=window.setInterval(()=>{if(navigator.onLine&&document.visibilityState==='visible')void sync(board.uid)},60000)
  return ()=>{clearInterval(retry);window.removeEventListener('online',check);window.removeEventListener('offline',check)}
 },[board.uid])
 function snapshot(form:HTMLFormElement,queued:boolean):LocalJob{
  if(!board.uid)throw Error('รอตรวจสิทธิ์ก่อน')
  if(queued&&photos.length&&!preview)throw Error('รอจัดภาพให้เสร็จก่อน')
  const values:Record<string,string>={}
  new FormData(form).forEach((v,k)=>{if(typeof v==='string')values[k]=v})
  values.mission=current?.id||'';values.event=selected?eventKey(selected):'';values.share_photo='yes'
  return {uid:board.uid,id:submission.current||draftId||crypto.randomUUID(),target:selected,mission:current?.id,values,...(queued?{photo:preview?.blob,files:photos}:{files:photos}),queued,created:Date.now()}
 }
 async function draft(){
  try{
   await autosave.flush()
   setSyncNote('เก็บร่างบนเครื่องนี้แล้ว ยังไม่ส่ง LINE')
   await Swal.fire('เก็บร่างแล้ว','เปิดจากรายการในเครื่องเดิม','success')
  }catch(e){await notice(e)}
 }
 async function restore(item:LocalJob){
  if(sending.current||item.queued||item.uid!==board.uid)return
  if(item.id===submission.current){jumpTo('patrol-form');return}
  if(autosave.dirty.current){
   try{await autosave.flush()}catch(e){await notice(e);return}
  }
  autosave.cancel()
  setEdited(true)
  const v=item.values
  setOp(v.operation?JSON.parse(v.operation):initial(v.source));setDraftId(item.id);submission.current=item.id;setMode(v.source||item.target?.source||'ลาดตระเวน')
  setLat(v.lat||'');setLng(v.lng||'');setVersion(n=>n+1)
  const extra=Object.fromEntries(Object.keys(fields).slice(2).filter(k=>v[k]).map(k=>[k,v[k]]))
  setSelected(item.target?{...item.target,extra:{...item.target.extra,...extra}}:null)
  setAreaOverride(v.area||null);setResumeId(item.mission||'')
  setPicked(v.rosterIds?v.rosterIds.split(','):[]);setMoo(Number(v.teamMoo)||device()?.moo||1);setBegin(v.shiftStart||'');setFinish(v.shiftEnd||'')
  setLeader(v.leader||'');setSize(v.team_size||'1');setTime(v.time||now())
  setDamage(v.damage_rai||'');setResult(v.result||'');setObstacles(v.obstacles||'')
  setPrevious([]);setPreview(null);setPhotos(item.files??(item.photo?[new File([item.photo],'draft.jpg',{type:'image/jpeg'})]:[]))
  requestAnimationFrame(()=>jumpTo('patrol-form'))
 }
 function resetForm(form:HTMLFormElement){
  setPicked([]);setBegin('');setFinish('');setSize('1')
  autosave.cancel();setEdited(false);setPreview(null)
  setAreaOverride(null);submission.current='';setDraftId('');setResumeId('')
  setPrevious([]);setDamage('');setResult('');setObstacles('');setAttempted(false)
  form.reset();setOp(initial());setMode('ลาดตระเวน');setSelected(null);setVersion(n=>n+1);setPhotos([]);setLat('');setLng('');setTime(now())
  document.querySelector('.patrol-work')?.scrollTo({top:0});window.scrollTo({top:0})
 }
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(busy||sending.current)return
  if(!preview){jumpTo('camera');return}
  if(!selected||blocked){jumpTo('position-panel');return}
  const form=e.currentTarget,data=new FormData(form)
  for(const name of ['leader','area','result']){
   if(!String(data.get(name)??'').trim()){jumpTo(name);return}
  }
  sending.current=true;setSubmitting(true);setBusy(true)
  try{
   // Drain draft writes before replacing this ID with a confirmed offline job.
   autosave.cancel()
   await autosave.pending.current
   try{parseOp(String(data.get('operation')),mode);if(op.ways.includes('โดรน')&&selected?.label.startsWith('GPS'))throw Error()}catch{throw Error('ตรวจวิธีปฏิบัติงาน ข้อมูลบิน หมุดเป้าหมาย และรหัสเหตุ BL-')}
   if(picked.length&&(!begin||!finish||begin>=finish||finish>now()))throw Error('ตรวจเวลาเริ่มและสิ้นสุด ต้องไม่เกินเวลาปัจจุบัน')
   const item=snapshot(form,true)
   submission.current=item.id
   let d
   try{
    if(!navigator.onLine)throw new TypeError('offline')
    d=await submitJob(item)
   }catch(e){
    if(navigator.onLine&&!(e instanceof TypeError))throw e
    setLocal(await jobs(item.uid,item));resetForm(form)
    await Swal.fire('เก็บไว้รอส่งแล้ว','ยังไม่ได้ส่ง LINE ระบบจะลองส่งเมื่อออนไลน์และเปิดหน้า Patrol บนเครื่องเดิม','info')
    return
   }
   if(!d)return
   await jobs(item.uid,item.id).then(setLocal).catch(()=>setSyncNote('บันทึกแล้ว แต่ลบร่างในเครื่องไม่ได้'))
   resetForm(form)
   await Promise.allSettled([reveal(item.id),load(0),update(),feedback(d,item.id)])
   document.querySelector('.patrol-map')?.scrollIntoView({block:'center'})
  }catch(e){await notice(e)}finally{sending.current=false;if(submission.current)void autosave.flush().catch(()=>{});setBusy(false);setSubmitting(false)}
 }
 async function retry(p:Patrol){
  if(!(await Swal.fire({title:'ลองส่งเฉพาะกลุ่มที่ค้าง?',text:'ตรวจประวัติใน LINE ก่อนเพื่อป้องกันข้อความซ้ำ',showCancelButton:true,confirmButtonText:'ลองส่งอีกครั้ง',cancelButtonText:'ยกเลิก'})).isConfirmed)return
  setBusy(true)
  try{const d=await api('PATCH',JSON.stringify({id:p.id}));await load(offset);await feedback(d,p.id)}
  catch(e){await notice(e)}finally{setBusy(false)}
 }
 const [adminLink,setAdminLink]=useState('/admin')
 useEffect(()=>{const param=new URLSearchParams(location.search).has('hotspot')?'hotspot':'mapPoint';const id=new URLSearchParams(location.search).get(param);if(id&&/^[a-f0-9-]{36}$/.test(id))setAdminLink('/admin?'+param+'='+id)},[])
 const [op,setOp]=useState(initial())
 const [mode,setMode]=useState('ลาดตระเวน')
 useEffect(()=>{if(new URLSearchParams(location.search).has("hotspot"))setMode("ดาวเทียม")},[])
 const [selected,setSelected]=useState<Target|null>(null)
 const [version,setVersion]=useState(0)
 function pick(t:Target){
  setOp(o=>({...o,confirmed:false}))
  setAreaOverride(null)
  setResumeId('')
  const lat=t.lat.toFixed(6),lng=t.lng.toFixed(6)
  setLat(lat);setLng(lng);setSelected({...t,lat:Number(lat),lng:Number(lng)});setVersion(n=>n+1)
 }
 function clearPoint(){
  setAreaOverride(null);setResumeId('');setLat('');setLng('');setSelected(null);setVersion(n=>n+1)
 }
 useEffect(()=>{
  if(!role||role==='viewer')return
  try{
   const pending=JSON.parse(sessionStorage.getItem('map-patrol')||'null')
   const query=new URLSearchParams(location.search)
   if(!pending||pending.expires<Date.now()||query.has('hotspot')||query.get('mapPoint')!==pending.id)return
   const t=targetOf(pending.point,true)
   if(!t)return
   if(!assessment(t.lat,t.lng).inside){sessionStorage.removeItem('map-patrol');setSyncNote('พิกัดนอกเขต · ดูได้บนแผนที่สาธารณะ');return}
   setMode('ดาวเทียม');pick(t)
   sessionStorage.removeItem('map-patrol');setAdminLink('/admin')
   window.history.replaceState(null,'','/patrol')
  }catch{}
 },[role])
 const key=selected?eventKey(selected):''
 const current=board.missions.find(m=>m.mine&&active(m)&&(resumeId?m.id===resumeId:!!key&&m.event_key===key))
 const blocked=!!selected&&(permission(selected)!=='allow'||(!!key&&!current&&!(field&&offline)))
 function resume(m:Mission){setMode(m.source);pick(m.target);setResumeId(m.id);jumpTo('position-panel')}
 const inside=selected&&assessment(selected.lat,selected.lng).inside
 const village=inside&&locate(selected,villages)
 const defaults:Record<string,string|undefined>={...selected?.extra,...(inside?{tambon:'บ่อหลวง',district:'ฮอด',province:'เชียงใหม่',region:'ภาคเหนือ'}:{}),...(selected?utm(selected):{})}
 const suggested=village?villageName(village):defaults.forestArea||(!inside&&defaults.tambon)||''
 const area=areaOverride??suggested
 const [edited,setEdited]=useState(false)
 const [overview,setOverview]=useState(false)
 const working=!!role&&role!=='viewer'
 useEffect(()=>{
  if(!working)return
  let live=true
  setMembers([]);setRosterNote('กำลังโหลดรายชื่อ…')
  api('GET',undefined,'?roster='+teamMoo).then(d=>{if(live){setMoo(d.moo);setMembers(d.rows);setRosterNote(d.rows.length?'':'ยังไม่มีทะเบียน กรอกจำนวนคนได้')}}).catch(()=>{if(live)setRosterNote('โหลดทะเบียนไม่ได้ ใช้จำนวนคนหรือลองใหม่เมื่อออนไลน์')})
  return ()=>{live=false}
 },[working,teamMoo])
 const changed=!!(op.ways.length||op.code||edited||selected||photos.length||result||obstacles||draftId)
 const autosave=useDraft(working?board.uid:'',changed,JSON.stringify([version,teamMoo,picked,begin,finish,leader,size,time,area,result,damage,obstacles,current?.id,mode,op]),photos,()=>{
  if(sending.current)throw Error('กำลังส่งรายงาน')
  const item=snapshot(document.getElementById('patrol-form') as HTMLFormElement,false)
  submission.current=item.id
  return item
 },setLocal)
 const latestDraft=local.filter(i=>!i.queued&&i.uid===board.uid).at(-1)
 useEffect(()=>{
  const back=()=>setOverview(false)
  window.addEventListener('popstate',back)
  return ()=>window.removeEventListener('popstate',back)
 },[])
 function openMap(){
  window.history.pushState({patrolOverview:true},'',location.href)
  setOverview(true)
 }
 function closeMap(){
  setOverview(false)
  if(history.state?.patrolOverview)history.back()
 }
 async function leave(staff:boolean){
  if(busy)return
  if(offline){await Swal.fire('ขณะนี้ออฟไลน์','ใช้แผนที่บ่อหลวงในเมนูลาดตระเวนได้โดยไม่ต้องออกจากหน้านี้','info');return}
  if(changed||submission.current){
   try{await autosave.flush()}catch{await Swal.fire('เก็บร่างไม่ได้','กรุณาตรวจพื้นที่ว่างในเครื่องก่อนออกจากหน้านี้','error');return}
   const answer=await Swal.fire({icon:'warning',title:'ยังมีรายงานที่ไม่ได้ส่ง',text:'เก็บร่างและภาพที่แนบไว้ในเครื่องนี้แล้ว ยังไม่ส่ง LINE',showCancelButton:true,focusConfirm:true,confirmButtonText:'ทำภารกิจต่อ',cancelButtonText:staff?'ไปที่ระบบเจ้าหน้าที่':'ออกจากโหมดลาดตระเวน'})
   if(answer.dismiss!==Swal.DismissReason.cancel)return
  }
  window.location.assign(staff?adminLink:'/')
 }
 return <main className={'min-h-screen bg-slate-50 text-slate-900 '+(role&&role!=='viewer'?'patrol-work':'')}>
 {working?<PatrolMenu offline={offline} field={field} count={local.length} busy={busy} status={autosave.status} overview={openMap} leave={leave}/>:<header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 p-5">
 <Link href="/" className="font-bold text-teal-800">← แผนที่บ่อหลวง</Link>
<a href="/patrol/training" target="_blank" rel="noopener noreferrer" className={btn}>ฝึกอบรม</a> {role?<Link className={btn} href={adminLink}>ระบบเจ้าหน้าที่</Link>:null}</div></header>}
 <div className="mx-auto max-w-6xl space-y-4 px-3 pt-4 pb-32 md:px-5">
 {working&&!changed&&latestDraft&&<button type="button" className="w-full rounded-xl border border-teal-300 bg-teal-50 p-3 text-left font-semibold text-teal-900" onClick={()=>restore(latestDraft)}>ทำต่อจากร่างล่าสุด · {latestDraft.values.area||'ยังไม่เลือกจุด'} · {latestDraft.values.time}</button>}
 {role&&role!=='viewer'?<div className="flex flex-wrap items-center justify-between gap-2">
 <div><p className="text-sm font-semibold text-teal-800">เทศบาลตำบลบ่อหลวง · 13 หมู่บ้าน</p><h1 className="text-xl font-bold">ลาดตระเวนไฟป่า หมอกควัน และฝุ่นละออง</h1>{today!==null&&<p className="text-sm text-teal-800">บัญชีนี้ส่งวันนี้ {today} ภารกิจ</p>}</div>
 <a href="/patrol/training" target="_blank" rel="noopener noreferrer" className={btn}>ฝึกอบรม</a><button type="button" onClick={()=>jumpTo("history")} className="text-sm font-semibold text-teal-800 underline">ประวัติภารกิจ ({count})</button></div>:<section className="rounded-2xl bg-teal-900 p-6 text-white">
 <p className="text-sm font-semibold text-teal-100">เทศบาลตำบลบ่อหลวง · ศูนย์บัญชาการเหตุการณ์อำเภอฮอด (ส่วนหน้า)</p>
 <h1 className="my-2 text-2xl font-bold md:text-3xl">ลาดตระเวนไฟป่า หมอกควัน และฝุ่นละออง</h1>
 <p>สำหรับทีมอาสาดับไฟป่า 13 หมู่บ้าน</p></section>}
 {!role&&msg==='กำลังตรวจสอบสิทธิ์…'&&<p>{msg}</p>}
 {!role&&msg!=='กำลังตรวจสอบสิทธิ์…'&&<><Activation/><div className="text-center"><Link href={adminLink} className="text-sm underline">ทางเข้าสำหรับเจ้าหน้าที่เทศบาล</Link></div></>}
 {field&&<p className="rounded-lg bg-teal-50 p-3 text-sm font-semibold text-teal-950">{offline?'ออฟไลน์ · เก็บในเครื่อง ยังไม่ส่ง LINE':'ออนไลน์'} · {leader} · หมู่ {device()?.moo} · เครื่อง {board.uid.slice(0,8)}</p>}
 {field&&offline&&!!key&&!current&&<p className="rounded bg-amber-50 p-3">ยังไม่ได้รับงานที่ศูนย์ · เมื่อออนไลน์ระบบจะตรวจสิทธิ์รับงานก่อนส่งรายงาน</p>}
  {role&&role!=='viewer'&&<Readiness blocked={blocked} offline={offline} busy={busy} photo={!!preview} revision={[version,leader,size,area,!!result.trim(),time].join(':')}/>}
 {role&&<div className="space-y-4">
 {role!=='viewer'&&<div className="min-w-0"><LocationPanel aerial={op.ways.includes("โดรน")} latest={latest} records={list} overview={overview} closeOverview={closeMap} offline={offline} board={board} current={current} update={update} mode={mode} switchMode={value=>{setMode(value);setOp(initial(value));clearPoint()}} selected={selected} pick={pick} reports={loadReports} busy={busy}/></div>}
 {role&&<MissionBoard board={board} resume={resume} reload={()=>void update().catch(notice)}/>}
 {role&&role!=='viewer'&&<><section id="local-jobs" className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
 <div className="flex items-center justify-between"><strong>{offline?'ออฟไลน์ · เก็บบนเครื่อง':'รายการในเครื่อง'} ({local.length})</strong><button type="button" className="min-h-10 font-bold text-teal-800 underline" disabled={busy||!board.uid} onClick={draft}>เก็บร่างพร้อมภาพ</button></div>
 <p className="text-xs text-slate-600">ร่างเก็บอัตโนมัติในเครื่องนี้ · ส่งเฉพาะรายการที่ยืนยันแล้วเมื่อออนไลน์</p>
 {syncNote&&<p role="status">{syncNote}</p>}
 {local.map(item=><div key={item.id} className="border-t py-2"><p>{item.values.area||'ยังไม่ระบุพื้นที่'} · {item.values.time} · {item.queued?'รอส่งอัตโนมัติ':'ร่าง'}</p>
 <button disabled={busy||offline&&item.queued} className="mr-4 min-h-10 underline" onClick={()=>item.queued?void sync(board.uid):restore(item)}>{item.queued?'ลองส่งอีกครั้ง':'เปิดร่าง'}</button>
 <button className="text-rose-800 underline" disabled={busy} onClick={async()=>{if(!syncing.current&&(await Swal.fire({title:'ลบรายการในเครื่องนี้?',showCancelButton:true,confirmButtonText:'ลบ',cancelButtonText:'ยกเลิก'})).isConfirmed){if(submission.current===item.id){
    autosave.cancel();await autosave.pending.current
    resetForm(document.getElementById('patrol-form') as HTMLFormElement)
   }
   setLocal(await jobs(board.uid,item.id))}}}>ลบ</button></div>)}
 </section></>}
 {role!=='viewer'&&<form id="patrol-form" onChange={()=>setEdited(true)} onClick={e=>{if((e.target as Element).closest('[aria-label="เพิ่มกำลังพล"],[aria-label="ลดกำลังพล"]'))setEdited(true)}} inert={submitting} onSubmit={save} onInvalid={e=>{setAttempted(true);(e.target as HTMLElement).closest('details')?.setAttribute('open','')}} className="h-fit min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 [&_label]:block [&_label]:font-semibold [&_input]:mt-1 [&_input]:block [&_input]:w-full [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:p-3 [&_textarea]:mt-1 [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-slate-300 [&_textarea]:p-3">
 <details key={board.uid} open={!board.leader} className="space-y-3 rounded-xl bg-slate-50 p-3">
 <summary className="cursor-pointer font-bold text-teal-900">{leader||'ระบุผู้รายงาน'} · {size} นาย · แก้ไขทีมและเวลา</summary>
 {attempted&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-950">โปรดตรวจช่องที่ยังไม่ครบก่อนส่ง</p>}
 <label>ผู้รายงาน<input list="volunteers" name="leader" maxLength={300} required value={leader} placeholder="กรอกครั้งแรก · ระบบจะจำชื่อหลังบันทึก" onChange={e=>setLeader(e.target.value)}/></label>
 <datalist id="volunteers">{board.names.map((n,i)=><option key={i} value={n}/>)}</datalist>
 <div className="space-y-2 rounded-xl bg-teal-50 p-3">
 <strong>ผู้ร่วมปฏิบัติงาน · หมู่ {teamMoo}</strong>
 {!device()&&<select aria-label="หมู่ของชุดปฏิบัติการ" value={teamMoo} disabled={!!picked.length} onChange={e=>setMoo(+e.target.value)}>{Array.from({length:13},(_,i)=><option key={i} value={i+1}>หมู่ {i+1}</option>)}</select>}
 <input type="hidden" name="teamMoo" value={teamMoo}/><input type="hidden" name="rosterIds" value={picked.join(',')}/>
 <p>{rosterNote||'เลือกทุกคนที่ร่วมงาน รวมผู้รายงานถ้าลงพื้นที่'}</p>
 <div className="max-h-56 overflow-auto">{members.map(m=><label key={m.id} className="flex min-h-11 items-center gap-3"><input style={{width:20,height:20}} type="checkbox" checked={picked.includes(m.id)} onChange={e=>{const ids=e.target.checked?[...picked,m.id]:picked.filter(x=>x!==m.id);setPicked(ids);setSize(String(ids.length||1))}}/>{m.label}</label>)}</div>
 {!!picked.length&&<><strong>เลือก {picked.length} นาย</strong> <button type="button" className="underline" onClick={()=>{setPicked([]);setSize('1')}}>ล้างรายชื่อที่เลือก</button>
 <label>เริ่มปฏิบัติงาน (ไทย)<input type="datetime-local" name="shiftStart" value={begin} onChange={e=>setBegin(e.target.value)}/></label>
 <label>สิ้นสุด (ไทย)<input type="datetime-local" name="shiftEnd" value={finish} onChange={e=>setFinish(e.target.value)}/></label></>}
 </div>
 {picked.length?<input type="hidden" name="team_size" value={picked.length}/>:( <div className="flex items-center justify-between gap-3"><strong>กำลังพล (นาย)</strong><div className="flex w-44 items-center gap-2"><button className={btn} type="button" aria-label="ลดกำลังพล" onClick={()=>setSize(String(Math.max(1,+size-1)))}>−</button><input aria-label="จำนวนกำลังพล" className="text-center" type="number" name="team_size" min="1" max="9999" value={size} onChange={e=>setSize(e.target.value)} required/><button className={btn} type="button" aria-label="เพิ่มกำลังพล" onClick={()=>setSize(String(Math.min(9999,+size+1)))}>+</button></div></div>)}
 <label>วันและเวลาปฏิบัติงาน (เวลาไทย)<input type="datetime-local" name="time" value={time} onChange={e=>setTime(e.target.value)} required/></label>


 </details>
 <input type="hidden" name="lat" value={lat}/>
 <input type="hidden" name="lng" value={lng}/>
 <Operation o={op} change={setOp} source={mode} gps={!!selected?.label.startsWith('GPS')}/>
 <input type="hidden" name="source" value={selected?.source??''}/>
 {Object.keys(fields).filter(k=>k!=='source').map(k=><input key={k} type="hidden" name={k} value={defaults[k]??''}/>)}
 {selected?<details key={version} open={!suggested} className="rounded-xl bg-teal-50 p-3">
 <summary className="cursor-pointer font-semibold text-teal-950">{!inside?'นอกเขต · ':''}{area||'ระบุชื่อพื้นที่'} · {selected.source}</summary>
 <label>ชื่อพื้นที่ / หมู่บ้าน<input name="area" value={area} onChange={e=>setAreaOverride(e.target.value)} placeholder="ชื่อสถานที่หรือจุดสังเกต" maxLength={200} required/></label>
 <p className="mt-2 text-sm">{lat}, {lng} · เปลี่ยนหมุดที่แผนที่</p>
 {selected.source==='ดาวเทียม'&&<p className="text-sm">{[defaults.satellite,defaults.hotspot,defaults.observed?.replace('T',' ')].filter(Boolean).join(' · ')}</p>}
 </details>:<input type="hidden" name="area" value=""/>}
 <fieldset disabled={busy} className="space-y-3 rounded-xl border border-slate-200 p-3">
 <legend className="font-bold">ภาพถ่าย 1–5 ภาพ · {photos.length}/5 ภาพ</legend>
 <div className="grid grid-cols-2 gap-2">
 <button type="button" id="camera" disabled={photos.length>=5} className="min-h-14 rounded-xl bg-teal-700 font-bold text-white disabled:opacity-50" onClick={()=>camera.current?.click()}>ถ่ายรูปใหม่</button>
 <button type="button" disabled={photos.length>=5} className={btn} onClick={()=>gallery.current?.click()}>เลือกจากคลัง</button></div>
 <input ref={camera} style={{display:'none'}} type="file" aria-label="กล้อง" accept="image/*" capture="environment" onChange={e=>addFiles(e.target)}/>
 <input ref={gallery} style={{display:'none'}} type="file" aria-label="คลังภาพ" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>addFiles(e.target)}/>
 <p className="text-xs text-slate-600">ภาพแรกเป็นภาพหลัก · JPG, PNG, WebP ไม่เกิน 10 MB/ภาพ</p>
 {photos.length>0&&<div className="flex flex-wrap gap-2">{photos.map((f,i)=><button key={i} type="button" className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-800" onClick={()=>choose(photos.filter((_,j)=>j!==i))}>ลบภาพ {i+1}</button>)}</div>}
 {preview?<figure><img src={preview.url} className="w-full rounded-lg" alt="ตัวอย่างภาพที่จะส่ง LINE"/><figcaption className="mt-2 text-sm">ภาพที่บันทึกและส่งเข้า LINE ทั้งสองกลุ่ม โปรดตรวจใบหน้า ข้อมูลส่วนบุคคล และพิกัดที่ติดมากับภาพ</figcaption></figure>:photos.length>0?<p>กำลังจัดภาพ…</p>:null}
 </fieldset>
 <h2 className="border-t border-slate-200 pt-4 text-lg font-bold text-teal-900">ผลการตรวจ · แตะเลือก 1 ข้อ</h2>
 <div id="result" tabIndex={-1} className="grid grid-cols-2 gap-2">{['ไม่พบเหตุ','พบกลุ่มควัน','พบไฟป่า','พบการเผาในที่โล่ง','พบพื้นที่เสี่ยง','ตรวจสอบไม่ได้','อื่น ๆ','อยู่ระหว่างควบคุมเพลิง','ควบคุมเพลิงได้แล้ว','ขอสนับสนุนกำลังเพิ่มเติม','เสร็จสิ้นการตรวจ'].map(text=><button type="button" key={text} aria-pressed={result.startsWith(text)} className="field-choice" onClick={()=>setResult(text)}>{text}</button>)}</div>
 <details key={'result'+draftId} className="space-y-2">
 <summary className="cursor-pointer py-2 font-semibold text-teal-800">พิมพ์หรือพูดผลเพิ่มเติม (ถ้ามี)</summary>
 <Voice append={text=>setResult(r=>(r+' '+text).trim().slice(0,1200))}/>
 <label>ผลการตรวจ <span className="text-sm font-normal text-slate-600">{result.length}/1200</span><textarea name="result" value={result} onChange={e=>setResult(e.target.value)} maxLength={1200} required placeholder="แตะข้อความด้านบน หรือพิมพ์ผลการตรวจ"/></label>
 </details>
 {/ไฟป่า|เพลิง/.test(result)&&<label>พื้นที่เสียหายโดยประมาณ (ไร่) <span className="font-normal">ยังไม่ทราบให้เว้นว่าง</span><input name="damage_rai" type="number" inputMode="decimal" step="0.01" min="0" max="999999" value={damage} onChange={e=>setDamage(e.target.value)}/></label>}
 <details key={'obstacles'+draftId} className="space-y-2">
 <summary className="cursor-pointer py-2 font-semibold text-teal-800">เพิ่มอุปสรรค (ถ้ามี)</summary>
 <div className="grid grid-cols-2 gap-2">{['ไม่มีอุปสรรค','พื้นที่ลาดชัน','เข้าถึงพื้นที่ไม่ได้','สัญญาณโทรศัพท์ไม่ดี','กำลังพลไม่เพียงพอ','อุปกรณ์ไม่เพียงพอ'].map((text,i)=><button key={text} type="button" className="field-choice" aria-pressed={obstacles.includes(text)} onClick={()=>setObstacles(v=>!i?text:v.includes(text)?v.split(' · ').filter(t=>t!==text).join(' · '):[v==='ไม่มีอุปสรรค'?'':v,text].filter(Boolean).join(' · ').slice(0,600))}>{text}</button>)}</div>
 <Voice append={text=>setObstacles(v=>(v+' '+text).trim().slice(0,600))}/>
 <label>ปัญหาและอุปสรรค<textarea name="obstacles" value={obstacles} onChange={e=>setObstacles(e.target.value)} maxLength={600} placeholder="ระบุเฉพาะที่พบ"/></label>
 </details>
 <div className="rounded-xl bg-teal-50 p-4 text-sm leading-6 text-teal-950">
 <h3 className="font-bold">ตรวจภาพและข้อความก่อนส่ง</h3>
 <p>ผู้รายงาน {leader||"—"} · กำลังพล {size} นาย · {area||"ยังไม่ได้เลือกจุด"} · {time.replace("T"," ")}</p>
 <p>ผลการตรวจ {result||"—"}{obstacles.trim()&&" · อุปสรรค "+obstacles}</p>
 <p>{offline?'เมื่อออนไลน์และเปิดหน้านี้ ระบบจะส่งภาพและรายงานถึง':'รายงานพร้อมภาพส่งทันทีถึง'} {groups.fire} และ {groups.village} เฉพาะกลุ่มสิงห์ไฟจะได้รับลิงก์พิกัด</p>
 <p>หลีกเลี่ยงใบหน้า เบอร์โทร และข้อมูลส่วนบุคคลในภาพและข้อความ <Link href="/privacy" target="_blank" className="underline">นโยบายความเป็นส่วนตัว</Link></p></div>
 </form>}
 <details id="history" className="min-w-0 space-y-3 lg:col-span-2"><summary className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 font-bold">ประวัติภารกิจ · {count} รายการ</summary>
 {!count&&<p>ยังไม่มีการบันทึกภารกิจ</p>}
 {list.map(p=><article key={p.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 wrap-anywhere">
 <p className="text-sm font-semibold text-teal-800">เลขภารกิจ {p.id.slice(0,12).toUpperCase()}</p><h3 className="text-lg font-bold">{p.area}</h3>
 <p>{new Date(p.occurred_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})} · {p.leader} · {p.team_size} นาย</p>
 {p.field_data&&Object.keys(p.field_data).length>0&&<details><summary className="cursor-pointer text-teal-800">ข้อมูลพื้นที่และจุดความร้อน</summary>{Object.entries(p.field_data).filter(([k])=>!k.startsWith("_")).map(([k,v])=><p key={k}>{fields[k as keyof typeof fields]} · {v}</p>)}</details>}
 <p>ผลการตรวจ · {p.result}</p>{p.obstacles&&<p>อุปสรรค · {p.obstacles}</p>}
 <div className="flex flex-wrap gap-3"><a className={btn} href={'https://www.google.com/maps?q='+p.lat+','+p.lng} target="_blank" rel="noreferrer">ดูพิกัด</a>
 <button className={btn} onClick={async()=>{try{const d=await api('GET',undefined,'?photo='+p.id);await Swal.fire({imageUrl:'data:image/jpeg;base64,'+d.photo,imageAlt:'ภาพภารกิจ',confirmButtonText:'ปิด'})}catch(e){await notice(e)}}}>ดูรูปภาพ</button></div>
 <p className="text-sm text-slate-700">Google Drive · ยังไม่ยืนยันการสำรอง</p>
 {(['fire','village'] as const).map(k=><p key={k} className="text-sm">{groups[k]} · {(k==='fire'?p.fire_sent:p.village_sent)?'LINE รับแล้ว':p.auto_send?'ยังไม่ยืนยันการส่ง':'รายงานเดิม'}</p>)}
 {p.auto_send&&(!p.fire_sent||!p.village_sent)&&(role==='approver'||role==='admin')&&<button className={btn} disabled={busy} onClick={()=>retry(p)}>ลองส่งกลุ่มที่ค้างอีกครั้ง</button>}</article>)}
 <div className="flex gap-3">{offset>0&&<button className={btn} onClick={()=>load(offset-10)}>ก่อนหน้า</button>}{offset+10<count&&<button className={btn} onClick={()=>load(offset+10)}>ถัดไป</button>}</div>
 {(role==='admin'||role==='approver')&&<details onToggle={async e=>{
 if(e.currentTarget.open)try{setSamples((await api('GET',undefined,'?mode=samples')).data)}catch(err){await notice(err)}
 }}><summary className="cursor-pointer p-3 text-amber-900">ข้อมูลทดสอบเดิม · อ่านอย่างเดียว</summary>
 {samples.map(p=><p key={p.id}>{p.area} · {p.id.slice(0,12)} · {p.result}</p>)}</details>}
 </details></div>}
 </div></main>
}

