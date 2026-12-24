import {staffServerClient} from '../staff/security'
import {dailyPoints,windowFor} from './daily'

export function cutoff(day:string){
 const end=Date.parse(day+'T07:00:00+07:00')
 return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(end)&&end<=Date.now()&&windowFor(end).key===day?end:null
}

// Match both the observation and ingestion cutoffs of the morning report.
export async function reportPoints(end:number,start=windowFor(end).start,received=end){
 const {data,count,error}=await staffServerClient().from('satellite_reports')
  .select('id,event_key,observed_at,cells,village,origin',{count:'exact'})
  .eq('eligible',true).eq('staff_watch',false)
  .gte('observed_at',new Date(start).toISOString()).lt('observed_at',new Date(end).toISOString())
  .lt('created_at',new Date(received).toISOString()).order('observed_at').order('id')
 if(error||!data||data.length!==count)return null
 return dailyPoints(end,data,{start,end})
}

export async function periodData(morning:number,round:string,at?:string){
 const now=Math.floor(Date.now()/60000)*60000
 const ceiling=Math.min(now,morning+17*3600000)
 const received=at&&/^\d{13}$/.test(at)?Number(at):ceiling
 if(received>ceiling||received<=morning)return null
 const pm=round==='pm'
 const end=pm?Math.min(morning+8*3600000,received):received
 const start=pm?morning:end-86400000
 const points=await reportPoints(end,start,received)
 if(!points)throw Error('satellite data unavailable')
 const stamp=(n:number)=>new Date(n+25200000).toISOString().slice(0,16).replace('T',' ')
 const clock=(n:number)=>stamp(n).slice(-5)
 const label=pm?(end<morning+8*3600000?'รอบบ่าย (ระหว่างรอบ)':'รอบบ่าย'):'สรุป 24 ชั่วโมง'
 const range=stamp(start)+' ถึงก่อน '+stamp(end)+' น. (ไทย) · อัปเดต '+clock(received)+' น.'
 const areas=points.map(p=>(p.village||'รอตรวจแนวเขต')+' · '+clock(Date.parse(p.observed_at))+' น.')
 const count=points.length+' จุด'
 const status=points.length?'ต้องตรวจยืนยันภาคสนาม':'ไม่พบจุดในทะเบียนรอบนี้'
 return {points,start,end,received,label,range,caption:clock(start)+' – '+clock(end)+' น.  •  เวลาไทย',details:{areas,count,status}}
}
