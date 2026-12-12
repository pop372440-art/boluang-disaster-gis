import boundary from '../../public/geojson/boluang.json' with {type:'json'}
import {containsPoint} from '../gis/area-context.ts'
import type {PolygonGeometry,Position} from '../radar/geojson-validation.ts'

export const bands=[
 {label:'ในเขตบ่อหลวง',color:'#dc2626'},
 {label:'นอกเขต ≤ 5 กม.',color:'#f97316'},
 {label:'นอกเขต > 5–10 กม.',color:'#facc15'},
 {label:'นอกเขต > 10 กม.',color:'#94a3b8'}
] as const
export function classify(inside:boolean,km:number){
 return inside?0:km<=5?1:km<=10?2:3
}
// Distance to the nearest point on any boundary segment in a local WGS84 tangent plane.
export function assessment(lat:number,lng:number){
 if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw Error('พิกัดไม่ถูกต้อง')
 const phi=lat*Math.PI/180,rad=Math.PI/180,q=1-0.00669437999*Math.sin(phi)**2
 const dx=rad*6378.137*Math.cos(phi)/Math.sqrt(q),dy=rad*6335.439327/q**1.5
 let km=Infinity,inside=false
 for(const f of boundary.features){
  const g=f.geometry as PolygonGeometry
  if(containsPoint([lng,lat],g))inside=true
  const rings=g.type==='Polygon'?g.coordinates as Position[][]:(g.coordinates as Position[][][]).flat()
  for(const ring of rings){
   for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const x=(ring[j][0]-lng)*dx,y=(ring[j][1]-lat)*dy
    const a=(ring[i][0]-ring[j][0])*dx,b=(ring[i][1]-ring[j][1])*dy
    const t=Math.min(1,Math.max(0,-(x*a+y*b)/(a*a+b*b||1)))
    km=Math.min(km,Math.hypot(x+t*a,y+t*b))
   }
  }
 }
 if(!Number.isFinite(km))throw Error('ไม่มีข้อมูลขอบเขต')
 const index=classify(inside,km)
 return {inside,km,index,...bands[index]}
}

export function addressParts(address:Record<string,string>){
 const province=address.province||address.state||''
 const district=address.county||address.city_district||address.district||address.state_district||''
 const tambon=address.subdistrict||address.municipality||address.suburb||address.city_block||address.town||address.village||''
 return {province:province.replace(/^จังหวัด/,'').trim(),district:district.replace(/^อำเภอ/,'').trim(),tambon:tambon.replace(/^ตำบล/,'').trim()}
}
