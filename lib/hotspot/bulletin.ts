import {base} from './notify.ts'
import {windowFor,type dailyCard} from './daily.ts'

type Card=ReturnType<typeof dailyCard>
// Read the stored 07:00 snapshot, including jobs queued before this release.
export function bulletin(day:string,card:Card){
 const values:string[]=[]
 function collect(node:unknown){
  if(!node||typeof node!=='object')return
  if('text' in node&&typeof node.text==='string')values.push(node.text)
  if('contents' in node&&Array.isArray(node.contents))node.contents.forEach(collect)
 }
 collect(card.contents.body)
 const end=Date.parse(day+'T07:00:00+07:00')
 const date=(ms:number)=>new Date(ms).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bangkok'})
 const count=card.altText.match(/จุดความร้อน (\d+ จุด|ข้อมูลไม่ครบ)/)?.[1]??'ข้อมูลไม่ครบ'
 const partial=values.some(s=>s.includes('ข้อมูลอาจไม่ครบ'))||count==='ข้อมูลไม่ครบ'
 const areas=values.filter(s=>/หมู่|บ้าน/.test(s)&&/·\s*\d+ จุด$/.test(s))
 const dust=values.find(s=>/^\d+\.\d+ µg/.test(s))?.split(' ')[0]
 const time=values.find(s=>s.startsWith('แบบจำลอง CAMS'))?.match(/\d\d:\d\d/)?.[0]
 const mean=values.find(s=>s.startsWith('เฉลี่ย 24 ชม.'))?.match(/(\d+\.\d+) µg/)?.[1]
 const stats=values.find(s=>s.startsWith('NOAA-20 เดือนนี้'))
 const month=stats?.match(/เดือนนี้ (\d+) จุด/)?.[1]
 const last=stats?.match(/ปีก่อน (\d+) จุด/)?.[1]
 const title=date(end)
 const status=partial?'ข้อมูลอาจไม่ครบ โปรดตรวจสอบทะเบียน':count==='0 จุด'?'ไม่พบจุดใหม่ในทะเบียนรอบนี้':'จุดความร้อนต้องตรวจยืนยันภาคสนาม'
 const text=['เรียน นายกเทศมนตรีตำบลบ่อหลวง','ผู้อำนวยการศูนย์ อปพร. เทศบาลตำบลบ่อหลวง',
 'สรุปเช้า '+title+' รอบ 07.00 น.','จุดความร้อนในเขต '+count,...areas.slice(0,3),status,
 'PM2.5 เฉลี่ย 24 ชม. '+(mean?mean+' µg/m³ (แบบจำลอง CAMS)':'ข้อมูลไม่ครบ'),'จึงเรียนมาเพื่อโปรดทราบ'].join('\n')
 const url=base+'/api/fire/infographic?day='+day+'&v=2'
 return {title,start:date(windowFor(end).start),count,areas,dust,time,mean,month,last,status,
 messages:[{type:'text',text},{type:'image',originalContentUrl:url,previewImageUrl:url+'&size=small'},card]}
}

import {locate,villageName} from '../gis/patrol-location.ts'
import {villageContexts} from '../gis/area-context.ts'
import blocks from '../../public/geojson/block.json' with {type:'json'}
import {localPoint,thaiTime} from './record.ts'

export function rankings(points:{lat:number,lng:number,at:number}[],end:number,total:number){
 const ids=new Set<string>(),counts=new Map<string,number>()
 const zones=villageContexts(blocks)
 for(const p of points){
  if(!Number.isFinite(p.at)||p.at>=end||thaiTime(p.at).slice(0,7)!==thaiTime(end).slice(0,7)||!localPoint(p.lat,p.lng))continue
  const id=[p.lat,p.lng,p.at].join('|')
  if(ids.has(id))continue
  ids.add(id)
  const village=locate(p,zones)
  const name=village?villageName(village):'รอตรวจแนวเขต'
  counts.set(name,(counts.get(name)||0)+1)
 }
 // If a late observation changed the archive, keep the original month comparison.
 return ids.size===total?[...counts].sort((a,b)=>b[1]-a[1]).slice(0,3):[]
}
