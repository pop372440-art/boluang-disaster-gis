import {assessment} from './boundary.ts'
import {locate,utm,villageName} from '../gis/patrol-location.ts'
import type {VillageContext} from '../gis/area-context.ts'

export const headers=['ID_Hotspot','ว/ด/ป','เวลา','LAT','LONG','POINT_X','POINT_Y','ดาวเทียม','ตำบล','อำเภอ','จังหวัด','ภาค','ชื่อพื้นที่','ประเภทป่าอนุรักษ์','สถานีฯที่รับผิดชอบ','สบอ. (ตามขอบเขตสถานีฯ)','สบอ. (ตามพื้นที่อนุรักษ์)','CONFEDENCE','ประเภท Hotspot','Link Google Map']
export const maxAge=6*3600000
export function thaiTime(timestamp:number){
 return new Date(timestamp+25200000).toISOString().slice(0,16)
}
export function excelDate(input:string){
 if(/^\d{5}(\.0+)?$/.test(input))return new Date((Number(input)-25569)*86400000).toISOString().slice(0,10)
 const m=input.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
 return m?[Number(m[3])-(Number(m[3])>2400?543:0),m[2].padStart(2,'0'),m[1].padStart(2,'0')].join('-'):input
}
export function excelTime(s:string){
 const m=s.match(/^(\d{1,2})(?:[.:](\d{1,2}))?$/)
 return m?m[1].padStart(2,'0')+':'+(m[2]||'0').padEnd(2,'0'):s
}
export function satelliteName(s:string){
 const code=s.toUpperCase().replace(/[ _-]/g,'')
 return ({N20:'NOAA-20',NOAA20:'NOAA-20',J1:'NOAA-20',N21:'NOAA-21',NOAA21:'NOAA-21',J2:'NOAA-21',N:'Suomi NPP',SNPP:'Suomi NPP',SUOMINPP:'Suomi NPP'} as Record<string,string>)[code]||s
}
export function record(input:unknown,zones:VillageContext[],now=Date.now()){
 if(!Array.isArray(input)||input.length!==20||input.some(x=>typeof x!=='string'||x.length>150||/[\x00-\x1f]/.test(x)))throw Error('ตรวจสอบข้อมูลทั้ง 20 ช่อง')
 const c:string[]=input.map(s=>s.trim())
 c[1]=excelDate(c[1]);c[2]=excelTime(c[2])
 const local=c[1]+'T'+c[2],ts=Date.parse(local+':00+07:00')
 if(!Number.isFinite(ts)||thaiTime(ts)!==local||ts>now)throw Error('ตรวจสอบวันและเวลาไทย')
 const lat=Number(c[3]),lng=Number(c[4])
 if(!(lat>5&&lat<21&&lng>97&&lng<106&&c[7]))throw Error('ตรวจสอบ LAT LONG และดาวเทียม')
 const band=assessment(lat,lng)
 const v=band.inside?locate({lat,lng},zones):null, village=v?villageName(v):band.inside?'ตำบลบ่อหลวง (รอตรวจหมู่บ้าน)':null
 const xy=utm({lat,lng})
 if(c[5]||c[6]){
  if(!c[5]||!c[6]||!Number.isFinite(+c[5]+ +c[6])||(xy.x&&xy.y&&Math.hypot(+c[5]-Number(xy.x),+c[6]-Number(xy.y))>100))throw Error('ตรวจสอบพิกัด UTM กับ LAT LONG')
 }else{c[5]=xy.x||'';c[6]=xy.y||''}
 if(band.inside){
  if(c[8]&&c[8].replace(/^ต(ำบล|\.)/,'').trim()!=='บ่อหลวง')throw Error('ตำบลไม่ตรงกับพิกัด')
  c[8]='บ่อหลวง';c[9]='ฮอด';c[10]='เชียงใหม่';c[11]='ภาคเหนือ';c[12] ||= village!
 }
 c[19]='https://www.google.com/maps?q='+lat+','+lng
 const event_key=[satelliteName(c[7]),local,lat.toFixed(5),lng.toFixed(5)].join('|')
 return {event_key,observed_at:new Date(ts).toISOString(),village,cells:c,eligible:band.inside&&now-ts<=maxAge,staff_watch:false}
}
export type Observation=ReturnType<typeof record>
export type Saved=Pick<Observation,'cells'|'observed_at'|'village'|'eligible'|'staff_watch'>&{id:string;origin:string;sent_at:string|null}
export function localPoint(latitude:unknown,longitude:unknown){
 const lat=Number(latitude),lng=Number(longitude)
 return lat>5&&lat<21&&lng>97&&lng<106&&assessment(lat,lng).inside
}
export function localRecord(row:Pick<Saved,'cells'>){
 return localPoint(row.cells?.[3],row.cells?.[4])
}
export function mayNotify(row:Saved, now=Date.now()){
 const age=now-Date.parse(row.observed_at)
 return row.eligible&&!row.staff_watch&&!row.sent_at&&age>=0&&age<=maxAge&&localRecord(row)
}
export function fromFeed(r:Record<string,unknown>){
 const t=Date.parse(String(r.acquiredAt))
 if(!Number.isFinite(t))throw Error('missing time')
 const date=thaiTime(t)
 return [r.ID_Hotspot??r.hotspot_id??r.id,date.slice(0,10),date.slice(11),r.latitude,r.longitude,'','',r.satellite,'','','','',r.area_name,r.forest_type,r.station_name,r.station_office,r.area_office,r.confidence??r.CONFEDENCE,r.hotspot_type,''].map(v=>String(v??''))
}
export function feedTarget(p:Saved){
 const c=p.cells
 return {incidentCode:incidentCode(p),latitude:+c[3],longitude:+c[4],satellite:c[7],acquiredAt:p.observed_at,ID_Hotspot:c[0],forest_type:c[13],station_name:c[14],station_office:c[15],area_office:c[16],confidence:c[17],hotspot_type:c[18],area_name:c[12]}
}

// The report UUID remains the canonical key. Use its prefix only for display.
export function incidentCode(p:Pick<Saved,'id'|'observed_at'>){
 const d=thaiTime(Date.parse(p.observed_at)).slice(0,10)
 return 'BL-'+String(+d.slice(0,4)+543).slice(-2)+d.slice(5,7)+d.slice(8)+'-'+p.id.replaceAll('-','').slice(0,12).toUpperCase()
}
