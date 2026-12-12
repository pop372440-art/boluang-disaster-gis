export type Patrol = {id:string;leader:string;team_size:number;area:string;lat:number;lng:number;occurred_at:string;result:string;obstacles:string;fire_sent:string|null;village_sent:string|null}
export const groups={fire:'สิงห์ไฟบ่อหลวง',village:'กน.ผญบ.ตำบลบ่อหลวง'}
export function patrolText(p:Patrol,channel:keyof typeof groups){
 const fire=channel==='fire'
 return [fire?'เรียน ผู้อำนวยการศูนย์':'รายงาน','ผลการลาดตระเวน • เทศบาลตำบลบ่อหลวง',
 new Date(p.occurred_at).toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'})+' น.',
 'พื้นที่ '+p.area, 'กำลังพล '+p.team_size+' นาย',
 'ผลการตรวจ '+p.result,'ปัญหาและอุปสรรค '+p.obstacles,
 ...(fire?['พิกัด https://www.google.com/maps?q='+p.lat+','+p.lng,'จึงเรียนมาเพื่อโปรดทราบ']:[])]
 .join('\n')
}
export function matchesGroup(name:string,channel:keyof typeof groups){
 if(channel==='village') return name.normalize('NFC').replace(/\s/gu,'')===groups.village
 const clean=name.normalize('NFC').replace(/[^ก-๙A-Za-z0-9]/gu,'')
 return clean===groups.fire
}
