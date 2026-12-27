export const drone='โดรนลาดตระเวน'
export const methods=['เดินเท้า','รถ','โดรน']
export const findings=['ไม่พบเหตุ','พบกลุ่มควัน','พบไฟป่า','พบการเผาในที่โล่ง','พบพื้นที่เสี่ยง','ตรวจสอบไม่ได้','อื่น ๆ']
export function initial(source=''){
 return {ways:source===drone?['โดรน']:[] as string[],start:'',minutes:'',launch:'',ground:'',code:'',confirmed:false}
}
export type Op=ReturnType<typeof initial>
export function parseOp(raw:string,source:string):Op{
 const o=JSON.parse(raw)
 if(!Array.isArray(o.ways)||!o.ways.length||o.ways.some((x:string)=>!methods.includes(x))||typeof o.code!=='string'||(o.code&&!/^BL-[A-Z0-9-]{4,40}$/.test(o.code)))throw Error()
 const base={...initial(),ways:methods.filter(x=>o.ways.includes(x)),code:o.code}
 if(!base.ways.includes('โดรน')){
  if(source===drone)throw Error()
  return base
 }
 if(o.confirmed!==true||typeof o.minutes!=='string'||!/^\d{1,4}$/.test(o.minutes)||+o.minutes<1||+o.minutes>1440||typeof o.start!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(o.start)||!['ประสานแล้ว','ยังไม่ได้ประสาน'].includes(o.ground)||typeof o.launch!=='string')throw Error()
 if(o.launch){
  const [a,b]=o.launch.split(',').map(Number)
  if(!/^\d{1,2}(\.\d{1,8})?,\s?\d{2,3}(\.\d{1,8})?$/.test(o.launch)||a>90||b>180)throw Error()
 }
 return {...base,start:o.start,minutes:o.minutes,launch:o.launch,ground:o.ground,confirmed:true}
}
export function finding(r:string){
 if(r.startsWith('ไม่พบเหตุ'))return findings[0]
 if(/^(พบไฟป่า|ควบคุมเพลิงได้แล้ว|อยู่ระหว่างควบคุมเพลิง)/.test(r))return findings[2]
 return findings.find(f=>r.startsWith(f))||'อื่น ๆ'
}
