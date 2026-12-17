import {cutoff,reportPoints} from '@/lib/hotspot/day-report'
import sharp from 'sharp'
import {staffServerClient} from '@/lib/staff/security'
import {localRecord} from '@/lib/hotspot/record'
import blocks from '@/public/geojson/block.json'
import boundary from '@/public/geojson/boluang.json'

const x=(lng:number)=>6378137*lng*Math.PI/180
const y=(lat:number)=>6378137*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))
export async function GET(req:Request){
 const params=new URL(req.url).searchParams
 const id=params.get('id'),day=params.get('day')
 const db=staffServerClient()
 const positions:number[][]=[]
 let missing=false
 if(day!==null){
  const end=cutoff(day)
  if(!end)return new Response(null,{status:400})
  const data=await reportPoints(end).catch(()=>null)
  missing=data===null
  for(const p of data??[])positions.push([x(+p.cells[4]),y(+p.cells[3])])
 }else{
 if(!id||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))return new Response(null,{status:400})
 const {data:p}=await db.from('satellite_reports').select('cells').eq('id',id).eq('eligible',true).eq('staff_watch',false).maybeSingle()
 if(!p||!localRecord(p))return new Response(null,{status:404})
 positions.push([x(+p.cells[4]),y(+p.cells[3])])
 }
 // The daily overview includes all village polygons even on quiet days.
 const frame=positions.slice()
 function include(coords:unknown){
  if(!Array.isArray(coords))return
  if(typeof coords[0]==='number')frame.push([x(coords[0]),y(coords[1])])
  else coords.forEach(include)
 }
 if(day)for(const f of [...boundary.features,...blocks.features])include(f.geometry.coordinates)
 const xs=frame.map(a=>a[0]),ys=frame.map(a=>a[1])
 const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2,width=640,height=416
 const scale=Math.max(16,(Math.max(...xs)-Math.min(...xs))/560,(Math.max(...ys)-Math.min(...ys))/320)
 const markers=positions.map(([a,b])=>'<circle cx="'+(320+(a-cx)/scale)+'" cy="'+(208+(cy-b)/scale)+'" r="10" fill="#ED5805" stroke="white" stroke-width="3"/>').join('')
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
  '<path d="'+reserve+'" stroke="#da97ff" stroke-width="'+(day?1.5:4)+'"/><path d="'+villages+'" stroke="#ffe650" stroke-width="'+(day?2:3)+'" stroke-dasharray="9 5"/><path d="'+edge+'" stroke="#3cddff" stroke-width="3"/></g>'+
  (missing?'<rect x="14" y="14" width="44" height="44" rx="12" fill="#944000"/><path d="M36 23v16m0 4v5" stroke="white" stroke-width="5"/>':'')+
  (day?markers:'<path d="M320 208 Q295 178 295 162 A25 25 0 1 1 345 162 Q345 178 320 208" fill="#d7132e" stroke="white" stroke-width="4"/><circle cx="320" cy="162" r="9" fill="white"/><circle cx="320" cy="208" r="5" fill="#d7132e" stroke="white" stroke-width="2"/>')+'</svg>'
 const img=photo?sharp(photo):sharp({create:{width,height,channels:3,background:'#244658'}})
 const bytes=await img.composite([{input:Buffer.from(svg)}]).jpeg({quality:88}).toBuffer()
 return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'image/jpeg','Cache-Control':missing?'no-store':'public,s-maxage='+(photo?86400:60),'X-Map-Points':missing?'unknown':String(positions.length),'X-Map-Base':photo?'EOX-2016':'boundary'}})
}
