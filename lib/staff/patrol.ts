import {sender} from '../hotspot/brand.ts'
export type Patrol = {mission_id?:string;field_data?:FieldData;auto_send?:boolean;id:string;leader:string;team_size:number;area:string;lat:number;lng:number;occurred_at:string;result:string;obstacles:string;fire_sent:string|null;village_sent:string|null}
export const groups={fire:'สิงห์ไฟบ่อหลวง',village:'กน.ผญบ.ตำบลบ่อหลวง'}
export function patrolText(p:Patrol,channel:keyof typeof groups){
 const d=p.field_data??{}
 const fire=channel==='fire'
 return [fire?'เรียน ผู้อำนวยการศูนย์':'รายงาน','ผลการลาดตระเวน • เทศบาลตำบลบ่อหลวง',
 new Date(p.occurred_at).toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'})+' น.',
 ...(d.source?['ที่มา '+d.source]:[]),
 ...(fire&&d.source==='ดาวเทียม'&&d.reference?.startsWith('BL-')?[d.reference]:[]),
 ['พื้นที่ '+p.area,d.tambon&&'ต.'+d.tambon,d.district&&'อ.'+d.district,d.province&&'จ.'+d.province].filter(Boolean).join(' '),
 ...([d.hotspot&&'จุดความร้อน '+d.hotspot,d.satellite,d.observed?.replace('T',' '),d.confidence,d.kind].filter(Boolean).join(' · ')||'').split('\n').filter(Boolean), 'กำลังพล '+p.team_size+' นาย',
 'ผลการตรวจ '+p.result,...(p.obstacles.trim()?['ปัญหาและอุปสรรค '+p.obstacles]:[]),
 ...(fire?['พิกัด https://www.google.com/maps?q='+p.lat+','+p.lng,'จึงเรียนมาเพื่อโปรดทราบ']:[])]
 .join('\n')
}
export function matchesGroup(name:string,channel:keyof typeof groups){
 if(channel==='village') return name.normalize('NFC').replace(/\s/gu,'')===groups.village
 const clean=name.normalize('NFC').replace(/[^ก-๙A-Za-z0-9]/gu,'')
 return clean===groups.fire
}

export const fields = {
  source:'ที่มาพิกัด', reference:'เลขอ้างอิงเหตุ', tambon:'ตำบล', district:'อำเภอ', province:'จังหวัด', region:'ภาค',
  hotspot:'รหัสจุดความร้อน (ID_Hotspot)', observed:'วันและเวลาที่ดาวเทียมตรวจพบ (ไทย)',
  satellite:'ดาวเทียม', confidence:'ความเชื่อมั่น', kind:'ประเภทจุดความร้อน',
  x:'POINT_X (UTM)', y:'POINT_Y (UTM)', forest:'ประเภทป่าอนุรักษ์',
  station:'สถานีที่รับผิดชอบ', stationOffice:'สบอ. ตามขอบเขตสถานี', areaOffice:'สบอ. ตามพื้นที่อนุรักษ์',forestArea:'ชื่อพื้นที่ตามดาวเทียม'
}
export type FieldData = Partial<Record<keyof typeof fields,string>>
export function readFields(get:(k:string)=>string){
 const data:FieldData={}
 for(const key of Object.keys(fields) as (keyof FieldData)[]){
  const value=get(key)
  if(!value)continue
  if(value.length>150||/[\r\n]/.test(value))throw Error(fields[key])
  data[key]=value
 }
 if(Boolean(data.x)!==Boolean(data.y)||[data.x,data.y].some(v=>v&&!/^\d+(\.\d+)?$/.test(v)))throw Error('POINT_X และ POINT_Y')
 if(data.observed){
  const t=Date.parse(data.observed+':00+07:00')
  if(!Number.isFinite(t)||t>Date.now()+60000)throw Error(fields.observed)
 }
 return data
}
export function patrolCard(p:Patrol,channel:keyof typeof groups){
 const lines=patrolText(p,channel).split('\n')
 const [heading,title,...body]=lines
 const fire=channel==='fire'
 const color=fire?'#00695C':'#175482'
 return {sender,type:'flex',altText:heading+' • '+title+' • '+p.area,contents:{
  type:'bubble',
  header:{type:'box',layout:'vertical',backgroundColor:color,contents:[
   {type:'text',text:heading,color:'#FFFFFF',weight:'bold',wrap:true},
   {type:'text',text:title,color:'#FFFFFF',size:'sm',wrap:true,margin:'md'}]},
  body:{type:'box',layout:'vertical',spacing:'md',contents:body.filter(s=>s.trim()&&!s.startsWith('พิกัด https://')).map(text=>({type:'text',text,wrap:true,size:'sm',color:'#203747'}))},
  ...(fire?{footer:{type:'box',layout:'vertical',contents:[{type:'button',style:'primary',color,action:{type:'uri',label:'เปิดพิกัดนำทาง',uri:'https://www.google.com/maps?q='+p.lat+','+p.lng}}]}}:{})
 }}
}
