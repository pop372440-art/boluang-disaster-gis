import {assessment} from './boundary.ts'
import {satelliteName,type Saved} from './record.ts'
export const base='https://boluang-disaster-gis.vercel.app'
export function message(p:Saved){
 const c=p.cells,url=base+'/api/fire/hotspot?id='+p.id+'&format='
 const watch=p.staff_watch
 const text=[watch?'เฝ้าระวังนอกเขต • เฉพาะเจ้าหน้าที่':'เรียน ผู้อำนวยการศูนย์','ศูนย์บัญชาการฯ เทศบาลตำบลบ่อหลวง','ตรวจพบจุดความร้อน 1 จุด · ยังไม่ยืนยันว่าเกิดไฟป่า',
 watch?'ห่างแนวเขตบ่อหลวงประมาณ '+assessment(+c[3],+c[4]).km.toFixed(2)+' กม.':p.village+' ต.บ่อหลวง อ.ฮอด จ.เชียงใหม่',c[12]!==p.village?c[12]:'',c[13],c[1].split('-').reverse().join('/')+' เวลา '+c[2]+' น. (ไทย)',
 satelliteName(c[7])+' · '+p.origin,c[0]?'ID '+c[0]:'',c[17]?'ความเชื่อมั่น '+c[17]:'',c[3]+', '+c[4],
 watch?'โปรดตรวจสอบข้อมูลและประสานพื้นที่รับผิดชอบ':'โปรดประสานหัวหน้าชุดเพื่อตรวจสอบพื้นที่และรายงานผล'].filter(Boolean)
 return {type:'flex',altText:watch?'เฝ้าระวังจุดความร้อนนอกเขตบ่อหลวง':'แจ้งจุดความร้อนรอตรวจสอบ · '+p.village,contents:{type:'bubble',
 header:{type:'box',layout:'vertical',backgroundColor:'#9A3412',contents:[{type:'text',text:text[0],weight:'bold',color:'#FFFFFF',wrap:true}]},
 body:{type:'box',layout:'vertical',spacing:'sm',contents:text.slice(1).map(t=>({type:'text',text:t,wrap:true,size:'sm'}))},
 footer:{type:'box',layout:'vertical',spacing:'sm',contents:[['เปิด Google Maps',c[19]],['ดาวน์โหลด Excel',url+'xlsx'],['ดาวน์โหลด KML',url+'kml'],['บันทึกผลลาดตระเวน',base+'/patrol?hotspot='+p.id]].slice(0,watch?3:4).map(([label,uri],i)=>({type:'button',height:'sm',style:i?'link':'primary',action:{type:'uri',label,uri}}))}}}
}
