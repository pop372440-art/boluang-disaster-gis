import {staffServerClient} from '../staff/security'
import {dailyPoints,windowFor} from './daily'

export function cutoff(day:string){
 const end=Date.parse(day+'T07:00:00+07:00')
 return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(end)&&end<=Date.now()&&windowFor(end).key===day?end:null
}

// Match both the observation and ingestion cutoffs of the morning report.
export async function reportPoints(end:number){
 const {start}=windowFor(end)
 const {data,count,error}=await staffServerClient().from('satellite_reports')
  .select('id,event_key,observed_at,cells,village,origin',{count:'exact'})
  .eq('eligible',true).eq('staff_watch',false)
  .gte('observed_at',new Date(start).toISOString()).lt('observed_at',new Date(end).toISOString())
  .lt('created_at',new Date(end).toISOString()).order('observed_at').order('id')
 if(error||!data||data.length!==count)return null
 return dailyPoints(end,data)
}
