import sharp from 'sharp'
import {staffServerClient} from '@/lib/staff/security'
import {localRecord} from '@/lib/hotspot/record'
import blocks from '@/public/geojson/block.json'
import boundary from '@/public/geojson/boluang.json'

const x=(lng:number)=>6378137*lng*Math.PI/180
const y=(lat:number)=>6378137*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))
export async function GET(req:Request){
 const id=new URL(req.url).searchParams.get('id')
 if(!id||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))return new Response(null,{status:400})
 const db=staffServerClient()
 const {data:p}=await db.from('satellite_reports').select('cells').eq('id',id).eq('eligible',true).eq('staff_watch',false).maybeSingle()
 if(!p||!localRecord(p))return new Response(null,{status:404})
 const cx=x(+p.cells[4]),cy=y(+p.cells[3]),width=640,height=416,scale=16
 const bbox=[cx-320*scale,cy-208*scale,cx+320*scale,cy+208*scale].join(',')
 const url='https://tiles.maps.eox.at/map?service=WMS&version=1.1.1&request=GetMap&layers=s2cloudless_3857,overlay_bright_3857&styles=&srs=EPSG:3857&bbox='+bbox+'&width=640&height=416&format=image/jpeg'
 const [photo,forest]=await Promise.all([
  fetch(url,{signal:AbortSignal.timeout(4700)}).then(async r=>{
   if(!r.ok||!r.headers.get('content-type')?.startsWith('image/jpeg'))return null
   return await sharp(Buffer.from(await r.arrayBuffer()),{limitInputPixels:1000000}).resize(width,height).jpeg().toBuffer()
  }).catch(()=>null),
  db.from('executive_forest_areas').select('features').eq('moo',0).abortSignal(AbortSignal.timeout(2500)).single().then(r=>r.data?.features??[],()=>[])
 ])
 function path(c:unknown):string{
  if(!Array.isArray(c)||!Array.isArray(c[0]))return ''
  if(typeof c[0][0]!=='number')return c.map(path).join('')
  const pts=c.map(([lng,lat])=>[320+(x(lng)-cx)/scale,208+(cy-y(lat))/scale])
  if(pts.every(p=>p[0]<0)||pts.every(p=>p[0]>width)||pts.every(p=>p[1]<0)||pts.every(p=>p[1]>height))return ''
  return 'M'+pts.map(([a,b])=>a.toFixed(1)+','+b.toFixed(1)).join('L')+'Z'
 }
 const villages=blocks.features.map(f=>path(f.geometry.coordinates)).join('')
 const reserve=forest.filter((f:{kind:string})=>f.kind==='reserve').map((f:{geom:{coordinates:unknown}})=>path(f.geom.coordinates)).join('')
 const edge=boundary.features.map(f=>path(f.geometry.coordinates)).join('')
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="416"><g fill="none">'+
  '<path d="'+reserve+'" stroke="#da97ff" stroke-width="4"/><path d="'+villages+'" stroke="#ffe650" stroke-width="3" stroke-dasharray="9 5"/><path d="'+edge+'" stroke="#3cddff" stroke-width="3"/></g>'+
  '<path d="M320 208 Q295 178 295 162 A25 25 0 1 1 345 162 Q345 178 320 208" fill="#d7132e" stroke="white" stroke-width="4"/><circle cx="320" cy="162" r="9" fill="white"/><circle cx="320" cy="208" r="5" fill="#d7132e" stroke="white" stroke-width="2"/></svg>'
 const img=photo?sharp(photo):sharp({create:{width,height,channels:3,background:'#244658'}})
 const bytes=await img.composite([{input:Buffer.from(svg)}]).jpeg({quality:88}).toBuffer()
 return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'image/jpeg','Cache-Control':'public,s-maxage='+(photo?86400:60),'X-Map-Base':photo?'EOX-2016':'boundary'}})
}
