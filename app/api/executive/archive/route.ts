import {day} from '@/lib/fire/model'
import {containsPoint} from '@/lib/gis/area-context'
import type {PolygonGeometry} from '@/lib/radar/geojson-validation'
import boundary from '@/public/geojson/boluang.json'

// Fixed windows and a single sensor keep historical comparisons consistent.
// No writes to the patrol register or notification pipeline.
export const maxDuration=60
export async function GET(req:Request){
 const month=new URL(req.url).searchParams.get('month')||''
 const today=day()
 if(!/^20\d\d-(0[1-9]|1[012])$/.test(month)||month<'2024-01'||month>today.slice(0,7))return Response.json({}, {status:400})
 const key=process.env.NASA_FIRMS_MAP_KEY
 if(!key)return Response.json({unavailable:true},{status:503})
 const first=Date.parse(month+'-01T00:00:00+07:00'),next=new Date(month+'-01T00:00:00Z')
 next.setUTCMonth(next.getUTCMonth()+1)
 const ms=86400000,start=Math.floor(first/ms),end=Math.min(Math.floor(Date.now()/ms),next.getTime()/ms-1)
 const urls=[]
 // FIRMS Area API accepts one through five UTC days per request.
 const windowDays=5
 for(let t=start;t<=end;t+=windowDays){
  const date=new Date(t*ms).toISOString().slice(0,10)
  const recent=(end===Math.floor(Date.now()/ms)||Date.now()-(t+windowDays)*ms<150*ms)
  const sensor=recent?'VIIRS_NOAA20_NRT':'VIIRS_NOAA20_SP'
  urls.push({sensor,url:'https://firms.modaps.eosdis.nasa.gov/api/area/csv/'+encodeURIComponent(key)+'/'+sensor+'/98.26,17.96,98.50,18.30/'+Math.min(windowDays,end-t+1)+'/'+date})
 }
 try{
  const sets=await Promise.all(urls.map(async({url})=>{
   const res=await fetch(url,{next:{revalidate:month===today.slice(0,7)?600:86400},signal:AbortSignal.timeout(18000)})
   if(!res.ok)throw Error('upstream')
   const [line,...rows]=(await res.text()).trim().split(/\r?\n/)
   const header=line.toLowerCase().split(',')
   const [y,x,d,t]=['latitude','longitude','acq_date','acq_time'].map(k=>header.indexOf(k))
   if(Math.min(y,x,d,t)<0)throw Error(/date|range|available/i.test(line)?'coverage':'schema')
   return rows.filter(Boolean).flatMap(row=>{
    const cells=row.split(','),lat=Number(cells[y]),lng=Number(cells[x]),time=cells[t].padStart(4,'0')
    const at=Date.parse(cells[d]+'T'+time.slice(0,2)+':'+time.slice(2)+':00Z')
    if(!Number.isFinite(at+lat+lng))throw Error()
    if(day(at).slice(0,7)!==month||!boundary.features.some(f=>containsPoint([lng,lat],f.geometry as PolygonGeometry)))return []
    return [{lat,lng,at}]
   })
  }))
  return Response.json({points:sets.flat(),source:urls[0].sensor},{headers:{'Cache-Control':'public,s-maxage='+(month===today.slice(0,7)?600:86400)}})
 }catch(e){
  const reason=e instanceof Error&&['upstream','coverage','schema'].includes(e.message)?e.message:'read'
  return Response.json({unavailable:true,reason},{status:503})
 }
}
