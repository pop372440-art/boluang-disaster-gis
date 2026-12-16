import {sender} from './brand.ts'
import {incidentCode,thaiTime,satelliteName,localRecord,type Saved} from './record.ts'
import references from '../../app/center/executive/settlements.json' with {type:'json'}
export const base='https://boluang-disaster-gis.vercel.app'
type Forest={name:string,agency:string,kind:string}
const clock=(ms:number)=>thaiTime(ms).replace('T',' ').replace(/^(\d+)-(\d+)-(\d+)/,(_,y,m,d)=>d+'/'+m+'/'+(+y+543))
const line=(text:string,bold=false)=>({type:'text',text,weight:bold?'bold':'regular',color:bold?'#163744':'#334155',wrap:true,size:bold?'md':'sm'})
const action=(label:string,uri:string)=>({type:'uri',label,uri})
function area(p:Saved){
 return p.village&&!p.village.includes('รอตรวจ')?p.village+' · ต.บ่อหลวง':'ในตำบลบ่อหลวง · รอตรวจแนวเขตหมู่บ้าน'
}
export function message(p:Saved,forests?:Forest[],now=Date.now()){
 const c=p.cells,url=base+'/api/fire/hotspot?id='+p.id+'&format='
 if(!p.eligible||p.staff_watch||!localRecord(p))throw Error('จุดนี้ไม่เข้าเกณฑ์ส่ง LINE')
 const confidence=({l:'ต่ำ',n:'ปกติ',h:'สูง',low:'ต่ำ',nominal:'ปกติ',high:'สูง'} as Record<string,string>)[c[17].toLowerCase()]||c[17]||'ไม่มีข้อมูล'
 const nearest=references.map(r=>({name:r.n,km:Math.hypot((r.lat- +c[3])*110.7,(r.lng- +c[4])*111.32*Math.cos(r.lat*Math.PI/180))})).sort((a,b)=>a.km-b.km)[0]
 const forest=forests?.length?forests.map(f=>(f.kind==='reference'?'แนวอ้างอิง OSM · รอตรวจสอบ ':'')+f.name+' · ประสาน '+f.agency):[forests?'ไม่พบแนวป่าในชั้นข้อมูลที่มี':'รอตรวจสอบข้อมูลป่า']
 const maps='https://www.google.com/maps?q='+Number(c[3])+','+Number(c[4])
 const code=incidentCode(p)
 return {sender,type:'flex',altText:'จุดความร้อนรอตรวจสอบ · '+area(p)+' · '+code,contents:{type:'bubble',
 header:{type:'box',layout:'vertical',backgroundColor:'#9A3412',contents:[{...line('เรียน ผู้อำนวยการศูนย์',true),color:'#FFFFFF'},{...line('จุดความร้อนรอตรวจสอบ · '+code),color:'#FFFFFF'}]},
 hero:{type:'image',url:base+'/api/fire/map?id='+p.id,size:'full',aspectRatio:'20:13',aspectMode:'cover',action:action('เปิดแผนที่',maps)},
 body:{type:'box',layout:'vertical',spacing:'sm',contents:[
 line(area(p),true),line('ยังไม่ยืนยันว่าเกิดไฟป่า · โปรดประสานหัวหน้าชุด'),
 line('ตรวจพบ '+clock(Date.parse(p.observed_at))+' น. (ไทย)'),
 line('แจ้ง '+clock(now)+' น. · '+satelliteName(c[7])+' · '+p.origin),
 line('ความเชื่อมั่น '+confidence),...forest.map(s=>line(s)),
 line('ระยะตรงถึง '+nearest.name+' ≈ '+nearest.km.toFixed(1)+' กม.'),
 line(c[3]+', '+c[4],true),line('UTM 47N · '+c[5]+' E · '+c[6]+' N'),
 {...line('ภาพพื้นหลังอ้างอิงปี 2016 เมื่อโหลดได้ · เส้นเหลืองเขตหมู่บ้าน ม่วงป่าสงวน · EOxCloudless © EOX (modified Copernicus Sentinel 2016) CC BY 4.0 · © OpenStreetMap contributors'),size:'xxs',action:action('แหล่งภาพ','https://cloudless.eox.at/')}]},
 footer:{type:'box',layout:'vertical',spacing:'sm',contents:[['เปิดและรับภารกิจ',base+'/patrol?hotspot='+p.id],['เปิด Google Maps',maps],['ดาวน์โหลด Excel',url+'xlsx'],['ดาวน์โหลด KML',url+'kml']].map(([label,uri],i)=>({type:'button',height:i<2?'md':'sm',style:i===0?'primary':i===1?'secondary':'link',action:action(label,uri)}))}}}
}
export function accepted(p:Saved,team:string,at:string){
 return {sender,type:'text',text:['รับภารกิจตรวจสอบแล้ว · '+incidentCode(p),area(p),'ชุดปฏิบัติการ '+team,'รับเมื่อ '+clock(Date.parse(at))+' น. (ไทย)','รอผลตรวจภาคสนาม',base+'/patrol?hotspot='+p.id].join('\n')}
}
