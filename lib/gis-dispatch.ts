export const departments=['สำนักปลัดเทศบาล','กองช่าง','กองการศึกษา','กองสาธารณสุขฯ','งานป้องกันฯ','กองคลัง']
export function isTrial(name:string){return name.normalize('NFKC').replace(/[\s\u200B-\u200D\uFEFF]/g,'').startsWith('นายทดสอบ')}
export function suggest(topic:string){
 const [office,tech,edu,health,rescue,finance]=departments
 if(/ไฟป่า|น้ำป่า|ดินโคลน|ต้นไม้ล้ม|อัคคีภัย|ภัยแล้ง|เหตุด่วน|สายไฟอันตราย/.test(topic))return rescue
 if(/โรงเรียน|สนามเด็กเล่น|ศูนย์เด็ก/.test(topic))return edu
 if(/ภาษี|รายได้/.test(topic))return finance
 if(/ขยะ|น้ำเสีย|กลิ่นเหม็น|สัตว์|เผาในที่โล่ง/.test(topic))return health
 if(/ถนน|สะพาน|ป้าย|ท่อ|ประปา|ไฟฟ้า|กิ่งไม้|ลำเหมือง|กีดขวาง/.test(topic))return tech
 if(/ป่า|หญ้ารก/.test(topic))return office
 return 'รอจำแนก'
}
export type Order={trial_stage?:string|null;department:string;partners:string[];instruction:string;revision:number;created_at:string}

export const stages:Record<string,string>={assigned:'มอบหมายแล้ว',working:'กำลังดำเนินการ',pending:'รออนุมัติปิดงาน',returned:'ส่งกลับแก้ไข',closed:'ดำเนินการเสร็จแล้ว'}
export function transitions(stage:string){
 if(stage==='pending')return ['closed','returned']
 if(stage==='assigned'||stage==='returned')return ['working']
 if(stage==='working')return ['pending']
 return []
}