import {staffServerClient} from '@/lib/staff/security'
import {cutoff,reportPoints} from '@/lib/hotspot/day-report'
import {base} from '@/lib/hotspot/notify'
import {bulletin,rankings} from '@/lib/hotspot/bulletin'
import {infographic} from '@/lib/hotspot/infographic'

export async function GET(request:Request){
 const q=new URL(request.url).searchParams
 const day=q.get('day')||''
 const end=cutoff(day)
 if(!end)return new Response(null,{status:400})
 const {data,error}=await staffServerClient().from('daily_fire_briefs').select('card').eq('report_day',day).maybeSingle()
 if(error||!data?.card)return new Response(null,{status:error?503:404})
 const info=bulletin(day,data.card)
 const [points,ranks]=await Promise.all([reportPoints(end),Number(info.month)>0?fetch(base+'/api/executive/archive?month='+day.slice(0,7),{signal:AbortSignal.timeout(3500),next:{revalidate:600}})
  .then(async r=>{if(!r.ok)return [];const data=await r.json();return data.source?.startsWith('VIIRS_NOAA20')?rankings(data.points,end,Number(info.month)):[]}).catch(()=>[]):[]])
 const image=await infographic(info,points,q.get('size')==='small',ranks)
 return new Response(new Uint8Array(image),{headers:{
  'Content-Type':'image/jpeg','Cache-Control':points?'public, max-age=3600, s-maxage=86400':'no-store'
 }})
}
