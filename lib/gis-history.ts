import {createHmac} from 'node:crypto'
import {stages} from '@/lib/gis-dispatch'
export function signature(id:string,expiry:number){
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!key)throw Error()
 return createHmac('sha256',key).update('gis-photo:'+id+':'+expiry).digest('hex')
}
export async function history(db:any,id:string,trial:boolean,staff=false){
 const key=trial?'trial_id':'report_id'
 async function rows(table:string,cols:string,col:string){
 const list:any[]=[]
 for(let i=0;;i+=300){
 const {data,error}=await db.from(table).select(cols).eq(col,id).order('created_at').order('id').range(i,i+299)
 if(error)throw error
 list.push(...data)
 if(data.length<300)return list
 }
 }
 const [orders,actions,notes]=await Promise.all([
 rows('gis_dispatch_orders','department,partners,trial_stage,routing_only,created_at'+(staff?',instruction':''),key),
 trial?[]:rows('staff_case_actions','action_kind,created_at'+(staff?',details':''),key),
 rows('gis_progress_notes','id,step,created_at,public_note,show_photo,has_photo'+(staff?',private_note':''),key)
 ])
 const labels:Record<string,string>={closure_request:'เสนอปิดงาน',closure_approval:'อนุมัติปิดงาน',closure_rejection:'ส่งกลับแก้ไข'}
 const expiry=Date.now()+300000
 const decisions=trial?orders.filter(o=>['closed','returned'].includes(o.trial_stage)):actions.filter(a=>['closure_approval','closure_rejection'].includes(a.action_kind))
 function visible(n:any){
 if(staff)return true
 if(!n.public_note&&!n.show_photo)return false
 if(n.step!=='ผลรอตรวจรับ')return true
 const next=decisions.find(d=>Date.parse(d.created_at)>Date.parse(n.created_at))
 return trial?next?.trial_stage==='closed':next?.action_kind==='closure_approval'
 }
 const events=[
 ...orders.map(o=>({time:o.created_at,title:o.routing_only?"ส่งต่อหน่วยงาน":stages[o.trial_stage||'assigned'],team:[o.department,...o.partners].join(' / '),internal:staff?o.instruction:undefined})),
 ...actions.map(a=>({time:a.created_at,title:labels[a.action_kind]||'บันทึกการดำเนินงาน',internal:staff?a.details:undefined})),
 ...notes.filter(visible).map(n=>({time:n.created_at,title:!staff&&n.step==="ผลรอตรวจรับ"?"รายงานผล":n.step,note:n.public_note,internal:staff?n.private_note:undefined,photo:n.has_photo&&(staff||n.show_photo)?'/api/report-status/photo?id='+n.id+'&expires='+expiry+'&sig='+signature(n.id,expiry):undefined}))
 ]
 return events.sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))
}