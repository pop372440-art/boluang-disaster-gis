import {localRecord,thaiTime} from './record.ts'
import {parseSourceTimestamp} from '../environment/source-quality.ts'
import {base} from './notify.ts'

export type DailyPoint={event_key:string,cells:string[],observed_at:string,village:string|null,origin:string}
export type MissionState={event_key:string,status:string}
export type Air={time?:string,pm2_5?:number|null}
const day=86400000
const date=(ms:number)=>new Date(ms).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bangkok'})
export function windowFor(now:number){
 const key=thaiTime(now).slice(0,10)
 const end=Date.parse(key+'T07:00:00+07:00')
 return {key,end,start:end-day,due:now>=end&&now<end+3600000}
}
function text(value:string,color='#24364B',size='sm',bold=false){
 return {type:'text',text:value,color,size,weight:bold?'bold':'regular',wrap:true}
}
export function dailyCard(now:number,rows:DailyPoint[]|null,missions:MissionState[]|null,air:Air|undefined,healthy:boolean){
 const {start,end}=windowFor(now)
 const points=Array.from(new Map((rows||[]).filter(p=>{
  const t=Date.parse(p.observed_at)
  return t>=start&&t<end&&localRecord(p)&&!/(mock|test|ทดสอบ)/i.test(p.origin+' '+p.cells[0])
 }).map(p=>[p.event_key,p])).values())
 const areas=new Map<string,number>()
 let unassigned=0,active=0,closed=0
 for(const p of points){
  const name=p.village&&!p.village.includes('รอตรวจ')?p.village:'รอตรวจแนวเขตหมู่บ้าน'
  areas.set(name,(areas.get(name)||0)+1)
  const teams=missions?.filter(m=>m.event_key==='sat:'+p.event_key)||[]
  if(!teams.length)unassigned++
  else if(teams.some(m=>!['done','clear'].includes(m.status)))active++
  else closed++
 }
 const top=[...areas].sort((a,b)=>b[1]-a[1])
 const at=parseSourceTimestamp(air?.time)
 const pm=air?.pm2_5
 const valid=at!==null&&at<=now&&now-at<=3*3600000&&typeof pm==='number'&&Number.isFinite(pm)&&pm>=0
 const dust=valid?pm.toFixed(1)+' µg/m³':'ไม่มีค่าล่าสุด'
 const count=rows&&(healthy||points.length)?points.length+' จุด':'ข้อมูลไม่ครบ'
 const sources=[...new Set(points.map(p=>p.origin))].join(' / ')
 const link=(label:string,path:string)=>({type:'button',height:'sm',style:'link',action:{type:'uri',label,uri:base+path}})
 return {type:'flex',altText:'บ่อหลวง · สรุปเช้า '+date(end)+' · จุดความร้อน '+count+' · PM2.5 '+dust,contents:{type:'bubble',
 header:{type:'box',layout:'vertical',backgroundColor:'#19344D',spacing:'sm',contents:[
 text('เรียน นายกเทศมนตรีตำบลบ่อหลวง','#FFFFFF','md',true),text('ผู้อำนวยการศูนย์ อปพร. เทศบาลตำบลบ่อหลวง','#F5D38B'),
 text('สรุปประจำวัน · '+date(end),'#FFFFFF','lg',true)]},
 body:{type:'box',layout:'vertical',spacing:'md',contents:[
 text('จุดความร้อนในตำบล · 13 หมู่บ้าน','#19344D','md',true),
 text(date(start)+' 07.00 ถึงก่อน 07.00 น. '+date(end)),
 text(count,'#AC430D','xxl',true),
 ...(!rows||!healthy?[text('ทะเบียนหรือระบบติดตามไม่พร้อม ข้อมูลอาจไม่ครบ','#A03315')]:[]),
 ...top.slice(0,4).map(([name,n])=>text(name+'  ·  '+n+' จุด')),
 ...(top.length>4?[text('พื้นที่อื่นรวม '+top.slice(4).reduce((s,r)=>s+r[1],0)+' จุด')]:[]),
 ...(points.length?[text(missions?'ยังไม่มีทีมรับในระบบ '+unassigned+' · กำลังดำเนินการ '+active+' · ปิดงาน '+closed+' จุด':'ยังตรวจสถานะทีมไม่ได้','#075E56','sm',true)]:[]),
 text('นับจุดในทะเบียนดาวเทียม อาจพบหลายจุดในเหตุเดียว ต้องตรวจยืนยันภาคสนาม','#536474','xs'),
 {type:'separator'},text('PM2.5 ณ จุดอ้างอิงตำบล','#19344D','md',true),
 text(dust,'#075E56','xl',true),
 text('แบบจำลอง Open-Meteo CAMS'+(valid?' · '+date(at)+' '+thaiTime(at).slice(11)+' น.':' · ข้อมูลขาดหรือล้าสมัย')),
 text('ค่าแบบจำลองรายชั่วโมง แยกจากค่าเฉลี่ย 24 ชั่วโมงของสถานีตรวจวัด','#536474','xs'),
 text('ทะเบียน '+(sources||'จุดความร้อนเทศบาล')+' · สรุป '+thaiTime(now).slice(11)+' น. ไทย','#536474','xs')]},
 footer:{type:'box',layout:'vertical',contents:[link('ศูนย์สถานการณ์','/center/executive'),link('ดูฝุ่นและอากาศ','/center/environment')]}}}
}
