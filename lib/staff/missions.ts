import {assessment} from '../hotspot/boundary.ts'
import {satelliteName} from '../hotspot/record.ts'
import type {Target} from '../gis/patrol-location.ts'
export const statusText={accepted:'รับภารกิจแล้ว',checking:'อยู่ระหว่างตรวจสอบ',fighting:'อยู่ระหว่างควบคุมเพลิง',done:'เสร็จสิ้น',clear:'ตรวจสอบแล้วไม่พบเหตุ'}
export type Mission={id:string;event_key:string;source:string;area:string;target:Target;status:keyof typeof statusText;updated_at:string;mine:boolean;team:string}
export const active=(m:Mission)=>!['clear','done'].includes(m.status)
export function eventKey(t:Target){
 if(t.source==='ประชาชนแจ้งเหตุ'&&t.extra?.reference)return 'citizen:'+t.extra.reference
 if(t.source==='ดาวเทียม'&&t.extra?.observed&&t.extra.satellite)
  return 'sat:'+ [satelliteName(t.extra.satellite),t.extra.observed,t.lat.toFixed(5),t.lng.toFixed(5)].join('|')
 return ''
}
export function permission(t:Target,coordinated:boolean){
 const index=assessment(t.lat,t.lng).index
 if(t.source!=='ดาวเทียม')return 'allow'
 return index===0?'allow':index===1?(coordinated?'allow':'coordinate'):'view'
}
export function nearby(lat:number,lng:number,x:number,y:number){
 return Math.round(Math.hypot((lat-x)*110700,(lng-y)*111320*Math.cos(lat*Math.PI/180)))
}
export function outcome(value:string){
 if(value.startsWith('ไม่พบเหตุ'))return 'clear'
 if(value.includes('ควบคุมเพลิงได้แล้ว')||value.startsWith('เสร็จสิ้น'))return 'done'
 if(value.includes('พบไฟป่า')||value.includes('อยู่ระหว่างควบคุมเพลิง'))return 'fighting'
 return 'checking'
}
