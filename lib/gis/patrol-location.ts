import {containsPoint,type VillageContext} from './area-context.ts'
import type {FieldData} from '../staff/patrol.ts'

export type Point={lat:number;lng:number}
export type Target=Point & {source:string;label:string;hasImage?:boolean;timestamp?:number;extra?:FieldData}
export function locate(p:Point, villages:VillageContext[]){
 const found=villages.filter(v=>containsPoint([p.lng,p.lat],v.feature.geometry))
 return found.length===1?found[0]:null
}
export const villageName=(v:VillageContext)=>v.name+' หมู่ '+v.feature.properties.moo
// WGS84 transverse Mercator, zone 47 north. Do not extrapolate outside the zone.
export function utm({lat,lng}:Point){
 if(!(lat>=0&&lat<=84&&lng>=96&&lng<102))return {}
 const rad=Math.PI/180,phi=lat*rad,a=6378137,e=0.00669437999014,k=0.9996
 const t=Math.tan(phi)**2,c=e/(1-e)*Math.cos(phi)**2,A=(lng-99)*rad*Math.cos(phi)
 const n=a/Math.sqrt(1-e*Math.sin(phi)**2)
 const m=a*((1-e/4-3*e**2/64-5*e**3/256)*phi-(3*e/8+3*e**2/32+45*e**3/1024)*Math.sin(2*phi)
 +(15*e**2/256+45*e**3/1024)*Math.sin(4*phi)-35*e**3/3072*Math.sin(6*phi))
 const x=500000+k*n*(A+(1-t+c)*A**3/6+(5-18*t+t*t+72*c-58*e/(1-e))*A**5/120)
 const y=k*(m+n*Math.tan(phi)*(A*A/2+(5-t+9*c+4*c*c)*A**4/24+(61-58*t+t*t+600*c-330*e/(1-e))*A**6/720))
 return {x:x.toFixed(2),y:y.toFixed(2)}
}
export function targetOf(r:Record<string,unknown>,sat:boolean):Target|null{
 const lat=Number(r.latitude),lng=Number(r.longitude)
 if(!(lat>5&&lat<21&&lng>97&&lng<106))return null
 const val=(...keys:string[])=>{for(const k of keys){const x=r[k];if((typeof x==='string'||typeof x==='number')&&String(x).trim())return String(x).trim().slice(0,150)}return ''}
 const ts=Date.parse(val(sat?'acquiredAt':'created_at'))
 const observed=Number.isFinite(ts)?new Date(ts+25200000).toISOString().slice(0,16):''
 const label=[sat?val('incidentCode'):'',sat?val('satellite'):val('risk_type'),observed.replace('T',' ')].filter(Boolean).join(' · ')
 if(!sat)return {lat,lng,label,hasImage:!!r.hasImage,timestamp:Number.isFinite(ts)?ts:undefined,source:'ประชาชนแจ้งเหตุ',extra:{reference:val('id')}}
 return {lat,lng,label,timestamp:Number.isFinite(ts)?ts:undefined,source:'ดาวเทียม',extra:{...(val('incidentCode')?{reference:val('incidentCode')}:{}),observed,forestArea:val('area_name','ชื่อพื้นที่'),satellite:val('satellite'),hotspot:val('ID_Hotspot','id_hotspot','hotspot_id','id'),
 confidence:val('confidence','CONFEDENCE'),kind:val('hotspot_type','ประเภท Hotspot'),forest:val('forest_type','ประเภทป่าอนุรักษ์'),
 station:val('station_name','สถานีฯที่รับผิดชอบ'),stationOffice:val('station_office','สบอ. (ตามขอบเขตสถานีฯ)'),areaOffice:val('area_office','สบอ. (ตามพื้นที่อนุรักษ์)')}}
}

export function parsePatrolCoordinates(value:string):Point|null{
 const pair=value.trim().match(/^(\d{1,2}(?:\.\d+)?)(?:\s*,\s*|\s+)(\d{2,3}(?:\.\d+)?)$/)
 if(!pair)return null
 const lat=Number(pair[1]),lng=Number(pair[2])
 return lat>5&&lat<21&&lng>97&&lng<106?{lat,lng}:null
}
export function isTestReport(name:unknown,description:unknown){
 return [name,description].some(value=>/^\s*(?:\[?ทดสอบ|ข้อมูลจำลอง|\[?(?:mock|demo|test(?:ing)?)\b)/i.test(String(value??'')))
}
