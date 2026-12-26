import {authenticateStaff,staffServerClient,staffErrorResponse,roleAtLeast} from '@/lib/staff/security'
import {assessment} from '@/lib/hotspot/boundary'
import {zones} from '@/lib/hotspot/server'
import {isTestReport,locate,villageName} from '@/lib/gis/patrol-location'
import {statusText} from '@/lib/staff/missions'
import {area,confirmed,day,prior,summary,states,type Incident,type Input,type XY} from '@/lib/fire/model'

type DB=ReturnType<typeof staffServerClient>
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Authorization'}})
const bad=(error:string)=>json({error},400)
const valid=(d:string)=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d)
const within=(lat:number,lng:number)=>Number.isFinite(lat)&&Number.isFinite(lng)&&assessment(lat,lng).inside
const village=(p:{lat:number,lng:number})=>{const v=locate(p,zones);return v?villageName(v):'รอตรวจแนวเขตหมู่บ้าน'}
async function all<T>(db:DB,table:string,order='id',cols='*'){
 const rows:T[]=[]
 for(;;){
  const {data,error,count}=await db.from(table).select(cols,{count:'exact'}).order(order).range(rows.length,rows.length+499)
  if(error||!data||count===null)throw Error()
  rows.push(...data as unknown as T[])
  if(rows.length===count)return rows
  if(!data.length||rows.length>count)throw Error()
 }
}
async function registry(db:DB){
 type Mission={id:string,event_key:string,owner_id:string,lat:number,lng:number,updated_at:string,status:keyof typeof statusText}
 const [records,inputs,missions,logs,profiles,teams,devices,coverage]=await Promise.all([
  all<Incident & {editor:string}>(db,'fire_incidents'),
  all<Input & {test_name:string,test_text:string}>(db,'fire_inputs','uid'),
  all<Mission>(db,'fire_missions','id','id,event_key,owner_id,lat,lng,updated_at,status'),
  all<{mission_id:string,created_at:string,status:keyof typeof statusText}>(db,'fire_mission_logs'),
  all<{user_id:string,display_name:string}>(db,'staff_profiles','user_id','user_id,display_name'),
  all<{user_id:string,leader:string}>(db,'fire_volunteers','user_id','user_id,leader'),
  all<{id:string,leader:string}>(db,'patrol_devices','id','id,leader'),
  all<{start_day:string,end_day:string,evidence:string,recorded:string}>(db,'fire_coverage')
 ])
 const names=new Map([...devices.map(r=>[r.id,r.leader] as const),...profiles.map(r=>[r.user_id,r.display_name] as const),...teams.map(r=>[r.user_id,r.leader] as const)])
 const patrolKeys=new Set(inputs.filter(r=>r.kind==='ลาดตระเวน').map(r=>r.key))
 let unlinked=0
 const groups=new Map<string,Input[]>()
 const add=(r:Input)=>{if(within(r.lat,r.lng))groups.set(r.key,[...(groups.get(r.key)||[]),r])}
 const blocked=new Set(inputs.filter(r=>isTestReport(r.test_name,r.test_text)||/mock|ทดสอบ|จำลอง/i.test(r.test_name+' '+r.test_text)).map(r=>r.key))
 for(const {test_name,test_text,...r} of inputs)if(!blocked.has(r.key)&&!isTestReport(test_name,test_text))add({...r,team:r.kind==='ลาดตระเวน'?test_name:''})
 for(const m of missions){
  if(blocked.has(m.event_key))continue
  if(m.event_key?.startsWith('patrol:')&&!patrolKeys.has(m.event_key)){
   if(!['done','clear'].includes(m.status))unlinked++
   continue
  }
  const team=names.get(m.owner_id)||''
  const p={key:m.event_key,lat:m.lat,lng:m.lng,team}
  add({...p,at_time:m.updated_at,kind:'ภารกิจ',detail:team+' · '+statusText[m.status],active:!['done','clear'].includes(m.status)})
  for(const l of logs.filter(l=>l.mission_id===m.id))add({...p,at_time:l.created_at,kind:'บันทึก',detail:team+' · '+statusText[l.status]})
 }
 const rows:Incident[]=[]
 function attach(row:Incident){
  const linked=row.keys.flatMap(k=>groups.get(k)||[]).sort((a,b)=>Date.parse(a.at_time)-Date.parse(b.at_time))
  const active=linked.filter(l=>l.active)
  const team=[...new Set(active.map(l=>l.team).filter(Boolean))].join(', ')||row.team||[...new Set(linked.map(l=>l.team).filter(Boolean))].join(', ')
  const missing=[row.village.startsWith('รอ')?'หมู่บ้าน':'',confirmed(row.state)?'':'ยืนยันเหตุ',team?'':'ทีม',linked.some(l=>['ลาดตระเวน','บันทึก'].includes(l.kind))?'':'รายงาน',linked.some(l=>l.photo_id)?'':'ภาพ',row.verified?'':'ยืนยันพื้นที่'].filter(Boolean)
  rows.push({...row,team,inputs:linked,missing})
  row.keys.forEach(k=>groups.delete(k))
 }
 for(const r of records)attach({...r,reviewer:names.get(r.editor)||r.editor})
 for(const [key,list] of groups){
  const p=list.sort((a,b)=>Date.parse(a.at_time)-Date.parse(b.at_time))[0]
  attach({keys:[key],occurred_at:p.at_time,lat:p.lat,lng:p.lng,village:village(p),state:'pending',team:'',land:'',cause:'',evidence:'',verified:false,shape:null,rai:list.find(l=>l.estimate!=null)?.estimate??null,revision:0,inputs:[],missing:[]})
 }
 return {unlinked,rows:rows.sort((a,b)=>Date.parse(b.occurred_at)-Date.parse(a.occurred_at)),coverage}
}
export async function GET(req:Request){
 try{
  const auth=req.headers.has('Authorization')?await authenticateStaff(req):null
  const db=auth?.client||staffServerClient()
  const q=new URL(req.url).searchParams
  const id=q.get('history')
  if(id&&auth){
   const {data,error}=await db.from('fire_versions').select('snapshot').eq('incident_id',id).order('revision',{ascending:false})
   if(error)throw error
   return json(data)
  }
  const from=q.get('from')||day(),to=q.get('to')||day(),selected=q.get('village')
  if(!valid(from)||!valid(to)||from>to||to>day())return bad('ตรวจสอบช่วงวันที่')
  const {rows,coverage,unlinked}=await registry(db)
  const scoped=rows.filter(r=>!selected||selected===r.village)
  function period(a:string,b:string){
   const list=scoped.filter(r=>{const d=day(Date.parse(r.occurred_at));return d>=a&&d<=b})
   const record=coverage.find(c=>c.start_day<=a&&c.end_day>=b&&list.every(r=>!r.revised||Date.parse(r.revised)<=Date.parse(c.recorded)))
   return {list,stats:{...summary(list),from:a,to:b,covered:!!record,reference:auth?record?.evidence:undefined}}
  }
  const current=period(from,to),last=period(prior(from),prior(to))
  const villages=zones.map(v=>({name:villageName(v),lat:v.lat,lng:v.lng,...summary(current.list.filter(r=>r.village===villageName(v)))}))
  const carry=scoped.filter(r=>day(Date.parse(r.occurred_at))<from&&(['fighting','checking'].includes(r.state)||r.inputs.some(i=>i.active)))
  return json({now:current.stats,last:last.stats,villages,at:new Date().toISOString(),carry:to===day()?carry.length:0,
   unlinked:auth?unlinked:0,rows:auth?current.list:[],backlog:auth&&to===day()?carry:[],edit:!!auth&&roleAtLeast(auth.role,'approver'),staff:!!auth})
 }catch(e){return staffErrorResponse(e)}
}
export async function POST(req:Request){
 try{
  const {client,user}=await authenticateStaff(req,{minimumRole:'approver'})
  const b=await req.json()
  const evidence=String(b.evidence||'').trim().slice(0,800)
  if(!evidence)return bad('ระบุหลักฐานอ้างอิง')
  if(b.coverage){
   if(!valid(b.from)||!valid(b.to)||b.from>b.to||b.to>=day())return bad('รับรองได้ถึงเมื่อวานเท่านั้น')
   const {error}=await client.from('fire_coverage').insert({start_day:b.from,end_day:b.to,evidence,editor:user.id})
   if(error)throw error
   return json({ok:true})
  }
  const {rows}=await registry(client)
  const base=rows.find(r=>b.id?r.id===b.id:!r.id&&r.keys[0]===b.key)
  if(!base||base.revision!==b.revision)return bad('มีการแก้ไขแล้ว โปรดโหลดใหม่')
  if(!Object.hasOwn(states,b.state)||b.state==='pending')return bad('เลือกสถานะ')
  const keys=[...new Set<string>([...base.keys,...(b.add||[])])]
  if(keys.some(k=>!base.keys.includes(k)&&!rows.some(r=>!r.id&&r.keys[0]===k)))return bad('ตรวจสอบรายการซ้ำอีกครั้ง')
  const shape:XY[]|null=b.shape?.length?b.shape:null
  if(shape&&(!Array.isArray(shape)||shape.length>250||shape.some(p=>!Array.isArray(p)||!within(p[0],p[1]))))return bad('ตรวจแนวพื้นที่ในเขตบ่อหลวง')
  const rai=shape?area(shape):b.rai===''||b.rai==null?null:Number(b.rai)
  if((shape&&!rai)||(rai!==null&&(!Number.isFinite(rai)||rai<0||rai>999999)))return bad('ตรวจพื้นที่หรือแนวเส้นตัดกัน')
  if(b.verified&&(rai===null||!confirmed(b.state)))return bad('ต้องยืนยันเหตุและระบุพื้นที่ก่อน')
  const text=(s:unknown)=>String(s||'').trim().slice(0,250)
  const row={keys,occurred_at:base.occurred_at,lat:base.lat,lng:base.lng,village:base.village,state:b.state,team:text(b.team),cause:text(b.cause),land:text(b.land),evidence,rai,shape,verified:b.verified===true,editor:user.id,revision:base.revision+1,revised:new Date().toISOString()}
  const t=client.from('fire_incidents')
  const {error,data}=await (base.id?t.update(row).eq('id',base.id).eq('revision',base.revision):t.insert(row)).select('id').single()
  if(error||!data)return bad('บันทึกไม่ได้ อาจมีผู้เชื่อมเหตุนี้แล้ว โปรดโหลดใหม่')
  return json({ok:true})
 }catch(e){return staffErrorResponse(e)}
}
