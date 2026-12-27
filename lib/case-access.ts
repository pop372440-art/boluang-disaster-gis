import {departments,suggest} from './gis-dispatch'
import type {SupabaseClient,User} from '@supabase/supabase-js'
export async function permitted(db:SupabaseClient,user:User,ids:string[]){
 const unit=user.app_metadata?.gis_department
 if(!unit)return new Set(ids)
 const ok=new Set<string>()
 if(!departments.includes(unit))return ok
 for(let i=0;i<ids.length;i+=50){
 const seen=new Set<string>()
 for(let j=0;;j+=300){
 const {data,error}=await db.from('gis_dispatch_orders').select('report_id,department,partners,revision').in('report_id',ids.slice(i,i+50)).order('revision',{ascending:false}).order('id').range(j,j+299)
 if(error)throw error
 for(const r of data){
 if(seen.has(r.report_id))continue
 seen.add(r.report_id)
 if(r.department===unit||r.partners?.includes(unit))ok.add(r.report_id)
 }
 if(data.length<300)break
 }
 const unassigned=ids.slice(i,i+50).filter(id=>!seen.has(id))
 if(unassigned.length){
 const res=await db.from('gis_live_reports').select('id,risk_type').eq('workflow_state','received').in('id',unassigned)
 if(res.error)throw res.error
 for(const r of res.data)if(suggest(r.risk_type)===unit)ok.add(r.id)
 }
 }
 return ok
}

import {rights,type Actor} from './case-policy'
export async function mayWork(db:SupabaseClient,a:Actor,id:string){
 const {data,error}=await db.from('gis_dispatch_orders').select('department,routing_only').eq('report_id',id).order('revision',{ascending:false}).limit(1)
 if(error)throw error
 return !!data[0]&&!data[0].routing_only&&rights(a,data[0].department).work
}
