import {authenticateStaff,staffErrorResponse,staffServerClient} from '@/lib/staff/security'
import {cutoff,reportPoints,periodData} from '@/lib/hotspot/day-report'
import {base} from '@/lib/hotspot/notify'
import {bulletin,rankings} from '@/lib/hotspot/bulletin'
import {infographic} from '@/lib/hotspot/infographic'

export async function GET(request:Request){
 const q=new URL(request.url).searchParams
 const official=q.get('staff')==='1'
 if(official){
  try{await authenticateStaff(request)}catch(error){return staffErrorResponse(error)}
 }
 const day=q.get('day')||''
 const end=cutoff(day)
 if(!end)return new Response(null,{status:400})
 const {data,error}=await staffServerClient().from('daily_fire_briefs').select('card').eq('report_day',day).maybeSingle()
 if(error||!data?.card)return new Response(null,{status:error?503:404})
 const info=bulletin(day,data.card)
 const round=q.get('round')
 const split=!official&&q.get('daily')==='1'&&(round==='pm'||round==='24h')
 const period=split?await periodData(end,round,q.get('at')||undefined):null
 if(split&&!period)return new Response(null,{status:404})
 if(period)Object.assign(info,period.details)
 const [points,ranks]=await Promise.all([period?.points??reportPoints(end),Number(info.month)>0?fetch(base+'/api/executive/archive?month='+day.slice(0,7),{signal:AbortSignal.timeout(3500),next:{revalidate:600}})
  .then(async r=>{if(!r.ok)return [];const data=await r.json();return data.source?.startsWith('VIIRS_NOAA20')?rankings(data.points,end,Number(info.month)):[]}).catch(()=>[]):[]])
 const extra=q.get('daily')==='1'?await summary(day,period?.end??end,period?.start):undefined
 const image=await infographic(info,points,q.get('size')==='small',ranks,extra,official,period)
 return new Response(new Uint8Array(image),{headers:{
  'Content-Type':'image/jpeg','Cache-Control':(official||q.get('daily')==='1')?'private, no-store':points?'public, max-age=3600, s-maxage=86400':'no-store'
 }})
}

async function summary(day:string,end:number,start=end-86400000){
 const weather=fetch('https://api.open-meteo.com/v1/forecast?latitude=18.1633&longitude=98.3744&timezone=Asia%2FBangkok&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m&start_date='+day+'&end_date='+day,{signal:AbortSignal.timeout(3500),next:{revalidate:86400}})
 .then(async response=>{
  const h=(await response.json()).hourly
  const i=h.time.indexOf(day+'T07:00')
  return [h.temperature_2m[i],h.relative_humidity_2m[i],h.wind_speed_10m[i]].map((v,j)=>Number.isFinite(v)?v+[' °C','%',' กม./ชม.'][j]:'ไม่มีข้อมูล')
 }).catch(()=>Array<string>(3).fill('ไม่มีข้อมูล'))
 const reports=staffServerClient().from('fire_patrols').select('id',{count:'exact',head:true})
 .not('id','in','(41bb9f9a-98c1-4c16-8900-6a7e134f9a3a,ad0b9fc4-0c94-4dd2-8e90-69052fc1ce7b)')
 .gte('occurred_at',new Date(start).toISOString()).lt('occurred_at',new Date(end).toISOString())
 const [values,{count}]=await Promise.all([weather,reports])
 return [...values,count==null?'ไม่มีข้อมูล':count+' รายการ']
}
