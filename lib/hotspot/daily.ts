import {localRecord,thaiTime} from './record.ts'
import {parseSourceTimestamp} from '../environment/source-quality.ts'
import type {Stats} from './brief-stats.ts'
import {base} from './notify.ts'

export type DailyPoint={id?:string,event_key:string,cells:string[],observed_at:string,village:string|null,origin:string}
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
export function dailyPoints(now:number,rows:DailyPoint[]|null,range?:{start:number;end:number}){
 const {start,end}=range??windowFor(now)
 const points=Array.from(new Map((rows||[]).filter(p=>{
  const t=Date.parse(p.observed_at)
  return t>=start&&t<end&&localRecord(p)&&!/(mock|test|ทดสอบ)/i.test(p.origin+' '+p.cells[0])
 }).map(p=>[p.event_key,p])).values())
 return points
}
export function level(value:number){
 return value<=15?'ดีมาก':value<=25?'ดี':value<=37.5?'ปานกลาง':value<=75?'เริ่มมีผลกระทบต่อสุขภาพ':'มีผลกระทบต่อสุขภาพ'
}
export function dailyCard(now:number,rows:DailyPoint[]|null,missions:MissionState[]|null,air:Air|undefined,healthy:boolean,stats?:Stats,mean:number|null=null){
 const {key,end}=windowFor(now)
 const points=dailyPoints(now,rows)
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
 const fighting=missions?.some(m=>m.status==='fighting'&&points.some(p=>m.event_key==='sat:'+p.event_key))
 if(mean!==null&&(!Number.isFinite(mean)||mean<0))mean=null
 const urgent=mean!==null&&mean>37.5
 const note=!rows||!healthy?'ข้อมูลอาจไม่ครบ · ตรวจสอบทะเบียนดาวเทียม':fighting?'ติดตามชุดที่กำลังควบคุมเพลิง':!missions&&points.length?'ยังตรวจสถานะทีมไม่ได้':unassigned?'ติดตามการรับงาน '+unassigned+' จุดกับหัวหน้าชุด':active?'ติดตามผลตรวจพื้นที่ '+active+' จุด':points.length?'ทุกจุดมีรายงานปิดงานแล้ว':'ไม่พบจุดใหม่ในทะเบียนรอบนี้'
 const navy='#17324D',green='#056052',red='#A52421',orange='#AE480B'
 const col=(label:string,n:number,color:string)=>({type:'box',layout:'vertical',flex:1,contents:[
  {...text(String(n),color,'xl',true),align:'center'},{...text(label,navy,'sm'),align:'center'}]})
 const button=(label:string,path:string,color?:string)=>({type:'button',height:'sm',style:color?'primary':'link',color:color||navy,action:{type:'uri',label,uri:base+path}})
 const val=(n:number|null)=>n===null?'ข้อมูลไม่ครบ':n+' จุด'
 const trend=stats&&stats.month!==null&&stats.previous!==null?stats.month-stats.previous:null
 const detail=missions&&points.length?' · ยังไม่มีทีมรับในระบบ '+unassigned+' · กำลังดำเนินการ '+active+' · ปิดงาน '+closed:''
 const band=mean===null?'#526374':mean<=15?'#075985':mean<=25?green:mean<=37.5?'#805400':mean<=75?orange:red
 const symbol=(kind:'fire'|'air')=>({
  type:'image',url:base+'/api/fire/symbol?kind='+kind,flex:0,size:'36px',aspectRatio:'1:1',aspectMode:'fit'
 })
 const airPanel={type:'box',layout:'vertical',backgroundColor:'#EAF6FA',cornerRadius:'lg',paddingAll:'lg',spacing:'sm',
  action:{type:'uri',uri:base+'/center/environment'},contents:[
   {type:'box',layout:'horizontal',alignItems:'center',spacing:'sm',contents:[
    symbol('air'),text('ฝุ่น PM2.5',navy,'xl',true),
    {...text('ดูเพิ่ม ›','#075985','sm',true),flex:0}]},
   text(dust,'#083D56',valid?'3xl':'lg',true),
   text('แบบจำลอง CAMS · '+(valid?thaiTime(at).slice(11)+' น.':'รอข้อมูลล่าสุด'),'#41566B','sm'),
   {type:'box',layout:'vertical',cornerRadius:'md',backgroundColor:band,paddingAll:'md',contents:[
    text(mean===null?'เฉลี่ย 24 ชม. ข้อมูลไม่ครบ':'เฉลี่ย 24 ชม.  '+mean.toFixed(1)+' µg/m³','#FFFFFF','md',true),
    ...(mean===null?[]:[text(level(mean),'#FFFFFF','lg',true)])]},
   ...(urgent?[text('ติดตามประกาศคุณภาพอากาศก่อนจัดกิจกรรมกลางแจ้ง',red,'sm',true)]:[])
  ]}
 const report='/api/fire/brief?day='+key
 const gis='/?layer=hotspot'
 const single=points.length===1?points[0]:undefined
 const actions=points.length?[
  button('รับภารกิจ',single?.id?'/patrol?hotspot='+single.id:report+'&format=patrol',green),
  button(single?'เปิด Google Maps':'เลือกจุดใน Google Maps',report+'&format=maps'),
  {type:'box',layout:'horizontal',contents:[button('โหลด Excel',report+'&format=xlsx'),button('โหลด KML',report+'&format=kml')]},
  button('เปิดแผนที่ GIS',gis)
 ]:[button('เปิดแผนที่ GIS',gis)]
 const map=base+'/api/fire/map?day='+key
 return {type:'flex',altText:'บ่อหลวง · '+date(end)+' · จุดความร้อน '+count+' · PM2.5 '+dust+detail,contents:{type:'bubble',size:'mega',
 header:{type:'box',layout:'vertical',backgroundColor:navy,paddingAll:'lg',spacing:'xs',contents:[
 text('เรียน นายกเทศมนตรีตำบลบ่อหลวง','#F5D38B','sm',true),
 text('สรุปเช้า · '+date(end),'#FFFFFF','xl',true)]},
 hero:{type:'image',url:map,size:'full',aspectRatio:'20:13',aspectMode:'cover',action:{type:'uri',uri:map}},
 body:{type:'box',layout:'vertical',spacing:'md',contents:[
 text('EOX 2016 · Copernicus Sentinel ปรับแต่ง CC BY 4.0 · © OpenStreetMap','#586879','xxs'),
 {type:'box',layout:'horizontal',alignItems:'center',spacing:'sm',contents:[
  symbol('fire'),text('จุดความร้อนในเขต',navy,'md',true),
  {...text(count,points.length?orange:healthy&&rows?green:navy,rows&&(healthy||points.length)?'xxl':'sm',true),flex:0}]},
 text(rows&&healthy&&!points.length?'ไม่พบจุดความร้อน · 24 ชม. ถึง 07.00 น.':'บ่อหลวง · 24 ชม. ถึง 07.00 น.',rows&&healthy&&!points.length?green:'#526374','sm'),
 ...top.slice(0,4).map(([name,n])=>text(name+'  ·  '+n+' จุด',navy,'md')),
 ...(top.length>4?[text('พื้นที่อื่นรวม '+top.slice(4).reduce((s,r)=>s+r[1],0)+' จุด')]:[]),
 ...(points.length&&missions?[{type:'box',layout:'horizontal',paddingAll:'md',backgroundColor:'#F1F5F9',cornerRadius:'md',contents:[
 col('รอรับ',unassigned,orange),col('ดำเนินการ',active,'#1D4E89'),col('ปิดงาน',closed,green)]}]:[]),
 ...(points.length||!healthy||!rows?[text(note,fighting?red:unassigned||!healthy||!rows?orange:green,'md',true)]:[]),
 ...(points.length?[text('จุดดาวเทียมต้องตรวจยืนยัน หลายจุดอาจเป็นเหตุเดียวกัน')]:[]),
 airPanel,
 ...(stats?[text('NOAA-20 เดือนนี้ '+val(stats.month)+(trend===null?'':trend===0?' · เท่าปีก่อน':' · '+(trend>0?'เพิ่มขึ้น ':'ลดลง ')+Math.abs(trend)+' จุด')+'\nช่วงเดียวกันปีก่อน '+val(stats.previous),navy,'sm')]:[]),
 text('NASA FIRMS · Open-Meteo CAMS','#536474','xs')]},
 footer:{type:'box',layout:'vertical',spacing:'sm',paddingTop:'none',contents:[...actions,button('ศูนย์สถานการณ์ผู้บริหาร','/center/executive',navy)]}}}
}
