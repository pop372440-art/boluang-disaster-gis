import {staffServerClient} from '@/lib/staff/security'

export const dynamic='force-dynamic'

// Public heartbeat only. Never return the monitor record or its credentials.
export async function GET(){
 try{
  const {data,error}=await staffServerClient().from('satellite_monitor')
   .select('checked_at,state').eq('singleton',true).abortSignal(AbortSignal.timeout(5000)).single()
  const time=Date.parse(data?.checked_at)
  if(error||!Number.isFinite(time))throw Error()
  const state=data.state==='ready'?'ready':data.state==='partial'?'partial':
   data.state==='ready:line_pending'?'pending':'unavailable'
  return Response.json({checkedAt:new Date(time).toISOString(),state,serverTime:Date.now()},
   {headers:{'Cache-Control':'public, max-age=0, s-maxage=30'}})
 }catch{
  return Response.json({state:'unknown'},{status:503,headers:{'Cache-Control':'no-store'}})
 }
}
