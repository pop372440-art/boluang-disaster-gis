import {relief} from './relief.ts'
import {satelliteName} from './record.ts'
import sharp from 'sharp'
import path from 'node:path'
import {villageContexts,containsPoint} from '../gis/area-context.ts'
import blocks from '../../public/geojson/block.json' with {type:'json'}
import district from '../../public/geojson/boluang.json' with {type:'json'}
import type {bulletin} from './bulletin.ts'
import type {DailyPoint} from './daily.ts'

async function fonts(){
 for(const name of ['NotoSans','NotoSansThai']){
  const fontfile=name==='NotoSans'?path.join(process.cwd(),'lib/hotspot/fonts/NotoSans-Bold.ttf'):path.join(process.cwd(),'lib/hotspot/fonts/NotoSansThai-Bold.ttf')
  await sharp({text:{text:name==='NotoSans'?'A':'ก',fontfile,font:'Noto Sans Thai, Noto Sans Bold 30'}}).png().toBuffer()
 }
}
export async function infographic(info:ReturnType<typeof bulletin>,points:DailyPoint[]|null,small=false,ranks:[string,number][]=[],extra?:string[],official=false,period?:{label:string;range:string;caption:string}|null ){
await fonts()
const escape=(t:string|number)=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const zones=villageContexts(blocks),ring=district.features[0].geometry.coordinates[0]
const a=Math.min(...ring.map(p=>p[0])),b=Math.max(...ring.map(p=>p[1]))
const project=([x,y]:number[])=>[(x-a)*.95,(b-y)]
const w=Math.max(...ring.map(p=>project(p)[0])),h=Math.max(...ring.map(p=>project(p)[1])),k=Math.min(584/w,769/h)
const xy=(p:number[])=>project(p).map((v,i)=>Math.round((i?679:839)+(v-[w,h][i]/2)*k))
const navy='#083e32',white='#ffffff',grey='#45675d',gold='#ffe39e'
let s=''
const box=(x:number,y:number,w:number,h:number,c:string,r=0)=>s+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" rx="'+r+'"/>'
const txt=(x:number,y:number,t:string|number,z=30,c=navy,b=700,m='start')=>s+='<text x="'+x+'" y="'+y+'" font-family="Noto Sans Thai, Noto Sans" font-size="'+z+'" fill="'+c+'" font-weight="'+b+'" text-anchor="'+m+'">'+escape(t)+'</text>'
const pic=(x:number,y:number,w:number,h:number,buf:Buffer)=>s+='<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" xlink:href="data:image/png;base64,'+buf.toString('base64')+'"/>'
const logo=await sharp(path.join(process.cwd(),'public/Logogis3.png')).resize(200,200).composite([{input:Buffer.from('<svg width="200" height="200"><circle cx="100" cy="100" r="98" fill="white"/></svg>'),blend:'dest-in'}]).png().toBuffer()
const svg=(x:number,y:number)=>Buffer.from('<svg width="'+x+'" height="'+y+'" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">'+s+'</svg>')
function flame(x:number,y:number){s+='<g transform="translate('+x+' '+y+')"><circle r="27" fill="#f45820" stroke="white" stroke-width="4"/><path fill="white" d="M-4 -18 Q-1 -12 -9 -5 C-23 13 1 23 11 11 Q19 3 8 -9 L6 -2 Q5 -12 -4 -18"/><path fill="#ffab24" d="M0 0 Q-11 12 0 14 Q10 12 0 0"/></g>'}
box(0,0,1200,extra?2234:1752,'#f1f6f0')
box(0,0,1200,205,navy);pic(37,27,104,104,logo)
txt(162,66,'เทศบาลตำบลบ่อหลวง  •  อำเภอฮอด  จังหวัดเชียงใหม่',30,gold)
txt(160,128,'สถานการณ์จุดความร้อนและฝุ่น PM2.5',51,white)
txt(47,181,period?period.label+'   '+info.title+'     |     '+period.caption:'รายงานเช้า   '+info.title+'     |     ตัดรอบ 07.00 น.',30,white)
box(0,205,1200,6,'#d6af61')
if(extra){
 box(0,211,1200,120,'#fff5dc')
 txt(42,258,official?'เรียน นายกเทศมนตรีตำบลบ่อหลวง ในฐานะผู้อำนวยการศูนย์ฯ':'ข้อมูลสาธารณะเพื่อการเฝ้าระวัง',33)
 txt(42,306,official?'ศูนย์ฯ ขอรายงานสถานการณ์ไฟป่าและฝุ่น PM2.5 ตำบลบ่อหลวง เพื่อโปรดทราบ':'จุดความร้อนจากดาวเทียมต้องตรวจสอบภาคสนามก่อนยืนยันเหตุไฟป่า',29)
 s+='<g transform="translate(0 120)">'
}
box(34,242,465,extra?493:403,white,24)
txt(62,298,'จุดความร้อนในตำบล',36)

txt(62,340,period?'ทะเบียนดาวเทียม  •  '+period.caption:'ทะเบียนดาวเทียม  •  ย้อนหลัง 24 ชั่วโมง',22,grey)
txt(55,445,info.count,info.count.includes('จุด')?84:48,'#bc4716')
info.areas.slice(0,3).forEach((name,i)=>txt(62,492+i*38,name,23))
txt(62,extra?693:615,info.status,20,'#994313')
if(extra)s+='<g transform="translate(0 90)">'
box(34,666,465,extra?570:480,navy,24)
txt(62,724,'จุดความร้อนสะสม',35,white)

txt(62,767,period?'NOAA-20  •  ถึงรอบเช้า 07.00 น.':'NOAA-20  •  ต้นเดือนถึงรอบนี้',24,'#c7e6da')
txt(60,856,info.month?info.month+' จุด':'ข้อมูลไม่ครบ',62,gold)
if(ranks.length){
 ranks.slice(0,3).forEach(([name,value],i)=>{
  const y=912+i*(extra?87:69)
  txt(62,y,name,24,white)
  txt(465,y,value+' จุด',24,white,700,'end')
  box(62,y+13,403,10,'#316256',5)
  box(62,y+13,403*value/ranks[0][1],10,'#8fe0b7',5)
 })
 txt(62,extra?1190:1123,'ช่วงเดียวกันปีก่อน '+(info.last?info.last+' จุด':'ข้อมูลไม่ครบ'),22,'#c7e6da')
}else{
const high=Math.max(1,Number(info.month||0),Number(info.last||0))
;[info.month,info.last].forEach((value,i)=>{
 const y=921+i*96
 txt(62,y,i?'ช่วงเดียวกันปีก่อน':'เดือนนี้',25,white)
 txt(465,y,value?value+' จุด':'—',26,white,700,'end')
 box(62,y+17,403,13,'#316256',6)
 if(value)box(62,y+17,403*Number(value)/high,13,'#8fe0b7',6)
})
txt(62,1112,'ที่มา NASA FIRMS',23,'#c7e6da')
}
if(extra)s+='</g>'
txt(537,260,'เขตตำบลบ่อหลวง  •  13 หมู่บ้าน',32)
const d=(r:number[][])=>'M'+r.map(p=>xy(p).join(',')).join('L')+'Z'
const shape=(r:number[][],c:string,l:string,t:number)=>s+='<path d="'+d(r)+'" fill="'+c+'" stroke="'+l+'" stroke-width="'+t+'" stroke-linejoin="round"/>'
const terrain=extra?await relief(a,b,Math.ceil(w*k),Math.ceil(h*k),k).catch(()=>null):null
if(extra){
 s+='<g transform="translate(839 767) scale(1.21) translate(-839 -679)">'
 const outline=d(ring)
 s+='<defs><clipPath id="land"><path d="'+outline+'"/></clipPath><linearGradient id="soil" x2="1" y2=".25"><stop stop-color="#312817"/><stop offset=".42" stop-color="#93633b"/><stop offset="1" stop-color="#49331d"/></linearGradient></defs>'
 for(let i=12;i>=1;i--)s+='<path transform="translate(-6 26)" d="'+outline+'" stroke="#15362b" stroke-width="'+i*2+'" fill="none" opacity=".035"/>'
 for(let i=18;i>0;i--)s+='<path transform="translate('+(-i*.3)+' '+i+')" d="'+outline+'" fill="url(#soil)" stroke="'+(i===18?'#382619':'none')+'"/>'
 shape(ring,'#346849','#79502b',4)
 s+='<g clip-path="url(#land)">'
 if(terrain)pic(839-w*k/2,679-h*k/2,Math.ceil(w*k),Math.ceil(h*k),terrain)
 s+='</g>'
}else{
 s+='<g transform="translate(0 9)">';shape(ring,'#083e32',navy,4);s+='</g>'
 shape(ring,'#bdd6bf',navy,5)
}
const marks:number[][]=[]
for(const v of zones){
const n=Number(v.feature.properties.moo),r=(v.feature.geometry.coordinates as number[][][])[0],pts=r.map(xy)
if(terrain){
 const hit=points?.some(p=>p.village?.endsWith('หมู่ '+n))
 s+='<path d="'+d(r)+'" fill="#f87312" fill-opacity="'+(hit ? 0.28 : 0)+'" stroke="#142d1b" stroke-opacity=".55" stroke-width="3.6"/>'
 shape(r,'none',hit?'#ffce52':white,hit?3:1.65)
}else shape(r,points?.some(p=>p.village?.endsWith('หมู่ '+n))?'#9c571f':['#17674e','#287f60','#408866','#19614f'][n%4],white,2.5)
let best=-1,pos=xy(r[0])
const min=Math.min(...r.map(p=>p[0])),max=Math.max(...r.map(p=>p[0])),lo=Math.min(...r.map(p=>p[1])),hi=Math.max(...r.map(p=>p[1]))
for(let x=min;x<max;x+=(max-min)/38)for(let y=lo;y<hi;y+=(hi-lo)/38){
if(!containsPoint([x,y],v.feature.geometry))continue
const [u,q]=xy([x,y]);let dist=Infinity
for(const [i,j] of pts)dist=Math.min(dist,(i-u)**2+(j-q)**2)
if(dist>best){best=dist;pos=[u,q]}}
marks.push([...pos,n]);}

if(extra){
 shape(ring,'none','#f3d38a',2.6)

}
const matched=points&&info.count===points.length+' จุด'
const pins=matched?points.map(p=>xy([+p.cells[4],+p.cells[3]])):[]
// Offset the labels in the narrow central villages, leaving the coordinates untouched.
const shifts:Record<number,number[]>={1:[-7,-6],2:[-21,-1],3:[1,7],4:[-9,1],5:[-28,16],6:[34,16],7:[-34,-2],8:[5,-31],9:[-4,-2],10:[-10,-1],11:[-1,-10]}
for(const [x,y,n] of marks){
 const v=zones.find(z=>Number(z.feature.properties.moo)===n)!
 const [dx,dy]=shifts[n]??[0,0]
 const label=n+' '+v.name.replace(/^บ้าน/,'')
 const cx=x+dx
 const candidates=[0,-30,30,-52,52].map(offset=>y+dy+offset).filter(q=>
  containsPoint([(cx-839)/(.95*k)+a+w/(2*.95),b-h/2-(q-679)/k],v.feature.geometry))
 const cy=candidates.find(q=>pins.every(([px,py])=>Math.abs(px-cx)>label.length*6+16||Math.abs(py-q)>32))??candidates[0]??y
 const color=points?.some(p=>p.village?.endsWith('หมู่ '+n))?'#793e14':'#073b31'
 s+='<g stroke="'+color+'" stroke-width="6" stroke-linejoin="round">'
 txt(cx,cy+8,label,21,white,700,'middle')
 s+='</g>'
 txt(cx,cy+8,label,21,white,700,'middle')
}
if(matched)for(const p of points){
 const [x,y]=xy([+p.cells[4],+p.cells[3]])
 s+='<g transform="translate('+x+' '+y+') scale(.72)">'
 flame(0,0)
 s+='</g>'
}
if(extra){
 s+='</g><g transform="translate(0 180)">'
 txt(600,1829,terrain?'ภูมิประเทศจำลอง • แสงเงาจากข้อมูลความสูง Mapzen Terrain Tiles / AWS • สีแสดงระดับความสูง':'แผนที่แนวเขต • ไม่สามารถโหลดข้อมูลความสูงได้',20,grey,700,'middle')
}
if(matched&&points.length){flame(568,1120);txt(609,1130,'จุดความร้อน',25)}
else if(!matched)txt(545,1130,'ไม่มีพิกัดที่ยืนยันได้',23,grey)
txt(852,1130,'ตัวเลข = หมู่ที่',25,grey)
box(34,1180,1132,249,'#d8edf0',24)
s+='<g transform="translate(68 1237)" stroke="#006584" stroke-width="7" fill="none" stroke-linecap="round"><path d="M0 0H31a10 10 0 1 0-10-10M0 14H54a11 11 0 1 0-10-15M9 28H30a10 10 0 1 1-10 10"/></g>'
txt(160,1265,'ฝุ่น PM2.5',48,'#06445d')
txt(66,1332,'จุดอ้างอิงตำบลบ่อหลวง',29,'#06445d')
txt(66,1383,'แบบจำลอง Open-Meteo CAMS',24,'#275a69',400)

for(const [x,label,num] of [[612,info.time?'เวลา '+info.time+' น.':'ค่ารายชั่วโมง',info.dust],[971,period?'เฉลี่ย 24 ชม. รอบเช้า':'เฉลี่ย 24 ชั่วโมง',info.mean]] as const){
 txt(x,1257,label,29,'#06445d',700,'middle')
 txt(x,1346,num??'ไม่มีข้อมูล',num?70:36,'#00577a',700,'middle')
 if(num)txt(x,1392,'µg/m³',30,'#06445d',700,'middle')
}
if(extra){
 box(34,1455,1132,132,white,20)
 ;(period?['อุณหภูมิ 07 น.','ความชื้น 07 น.','ลม 07 น.','รายงาน Patrol']:['อุณหภูมิ','ความชื้น','ความเร็วลม','รายงาน Patrol']).forEach((label,i)=>{
 const x=186+276*i
 txt(x,1503,label,26,grey,700,'middle')
 txt(x,1556,extra[i],32,navy,700,'middle')
 })
 s+='<g transform="translate(0 182)">'
}
txt(45,1475,period?'รอบข้อมูล '+period.range:'รอบข้อมูล '+info.start+' 07.00 น. ถึงก่อน '+info.title+' 07.00 น.  •  เวลาไทย',period?22:25,grey)
const sources=new Set<string>(),sensors=new Set<string>()
for(const p of matched?points:[]){
 const sensor=satelliteName(p.cells[7]||'')
 const known=['NOAA-20','NOAA-21','Suomi NPP'].includes(sensor)?sensor:''
 sources.add(/FIRMS/i.test(p.origin)?'NASA FIRMS':/GISTDA/i.test(p.origin)?'GISTDA':'ทะเบียนดาวเทียมเทศบาล')
 if(known)sensors.add(known)
}
box(44,1501,1112,2,'#c9d9d1')
txt(45,1542,'แหล่งข้อมูล',26)
txt(218,1542,'จุดความร้อนในรอบนี้  •  '+([...sources,...sensors].join(' / ')||'ทะเบียนดาวเทียมเทศบาลตำบลบ่อหลวง'),21,grey)
txt(218,1580,'ยอดสะสม  •  NASA FIRMS VIIRS (NOAA-20)     |     PM2.5  •  แบบจำลอง Open-Meteo CAMS',21,grey)
txt(218,1618,extra?'แนวเขต บ่อหลวง GIS   |   อากาศ 07.00 น. Open-Meteo   |   รายงานภาคสนาม Patrol':'แนวเขตอ้างอิง  •  บ่อหลวง GIS เทศบาลตำบลบ่อหลวง',21,grey)
box(0,1660,1200,92,navy)
txt(600,1718,'โดย ศูนย์อำนวยการเฉพาะกิจป้องกันและควบคุมไฟป่าและฝุ่นละออง ตำบลบ่อหลวง',27,white,700,'middle')
if(extra)s+='</g></g></g>'
return sharp(svg(1200,extra?2234:1752)).resize(small?600:1200).jpeg({quality:small?82:93}).toBuffer()
}
