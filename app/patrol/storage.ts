import type {Target} from '@/lib/gis/patrol-location'
export type LocalJob={id:string;uid:string;values:Record<string,string>;photo?:Blob;files?:File[];target:Target|null;mission?:string;created:number;queued:boolean}
function db(){
 return new Promise<IDBDatabase>((ok,fail)=>{
  const r=indexedDB.open('boluang-patrol-v1',1)
  r.onupgradeneeded=()=>r.result.createObjectStore('jobs',{keyPath:'id'}).createIndex('uid','uid')
  r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)
 })
}
export async function jobs(uid:string,change?:LocalJob|string){
 const d=await db()
 return new Promise<LocalJob[]>((ok,fail)=>{
  const t=d.transaction('jobs','readwrite'),store=t.objectStore('jobs')
  if(typeof change==='string')store.delete(change)
  else if(change)store.put(change)
  const query=store.index('uid').getAll(uid)
  t.oncomplete=()=>{d.close();ok(query.result.sort((a,b)=>a.created-b.created))}
  t.onabort=()=>{d.close();fail(t.error)}
 })
}
export function toForm(job:LocalJob){
 const form=new FormData()
 for(const [key,value] of Object.entries(job.values))form.set(key,value)
 form.set('submission',job.id);form.set('account',job.uid)
 if(job.photo)form.set('photo',job.photo,'patrol.jpg')
 return form
}
