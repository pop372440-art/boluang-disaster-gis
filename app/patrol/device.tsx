'use client'
import ActivationScan from './ActivationScan'
import {useEffect,useState,useRef} from 'react'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
type Device={id:string;leader:string;moo:number}
const key='bl-field-device'
export function device():Device|null{
 try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}
}
export function saved<T>(name:string):T|null{
 try{const d=device();return d?JSON.parse(localStorage.getItem(key+d.id+name)||'null'):null}catch{return null}
}
export function remember(name:string,value:unknown){
 const d=device()
 if(d)try{localStorage.setItem(key+d.id+name,JSON.stringify(value))}catch{window.dispatchEvent(new Event('field-storage-error'))}
}
export async function fieldHeaders():Promise<Record<string,string>>{
 const d=device()
 if(d)return {'X-Patrol-Device':d.id}
 const token=(await getBrowserSupabaseClient()?.auth.getSession())?.data.session?.access_token
 if(!token)throw Error('กรุณาเปิดสิทธิ์เครื่อง')
 return {Authorization:'Bearer '+token}
}
export async function fieldData(r:Response){
 const data=await r.json()
 if(!r.ok){
  const d=device()
  if(d&&data.code==='DEVICE_DISABLED'){
   for(const name of ['board','points'])localStorage.removeItem(key+d.id+name)
   localStorage.removeItem(key)
   sessionStorage.setItem('field-warning',data.error)
   location.reload()
  }
  if(r.status>=500)throw new TypeError('ระบบไม่พร้อมชั่วคราว')
  throw Error(data.error||'ทำรายการไม่ได้')
 }
 return data
}
export function Activation(){
 const submit=useRef<HTMLButtonElement>(null)
 const [code,setCode]=useState('')
 const [scanned,setScanned]=useState(false)
 const [error,setError]=useState(''),[busy,setBusy]=useState(false)
 useEffect(()=>{setError(sessionStorage.getItem('field-warning')||'');sessionStorage.removeItem('field-warning')},[])
 return <form className="mx-auto max-w-md space-y-4 rounded-2xl border bg-white p-5 shadow-sm" onSubmit={async e=>{
  e.preventDefault();if(busy)return;setBusy(true);setError('')
  try{
   if(!navigator.onLine)throw Error('เชื่อมต่ออินเทอร์เน็ตก่อนเปิดใช้เครื่องครั้งแรก')
   localStorage.setItem('field-storage-test','1');localStorage.removeItem('field-storage-test')
   const d=await fieldData(await fetch('/api/patrol-device',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'activate',code})}))
   localStorage.setItem(key,JSON.stringify(d))
   location.reload()
  }catch(e){setScanned(false);setError(e instanceof Error?e.message:'เปิดสิทธิ์ไม่สำเร็จ');setBusy(false)}
 }}>
 <h2 className="text-xl font-bold">เปิดใช้โทรศัพท์อาสา</h2>
 <p>เพิ่มหน้านี้ไว้บนหน้าจอหลัก แล้วเปิดจากไอคอนเพื่อเปิดใช้ครั้งแรกขณะมีอินเทอร์เน็ต</p>
 <ActivationScan disabled={busy} reset={()=>{setCode('');setScanned(false);setError('')}} found={value=>{
  setCode(value);setScanned(true);setError('')
  requestAnimationFrame(()=>submit.current?.scrollIntoView({block:'center'}))
 }}/>
 {scanned?<p role="status" className="rounded-lg bg-teal-50 p-3 font-semibold text-teal-900">อ่าน QR แล้ว กด “เปิดใช้เครื่องนี้” เพื่อยืนยัน</p>:<p className="text-center text-sm text-slate-600">หรือพิมพ์รหัสจากศูนย์</p>}
 <label className="block font-semibold">รหัสใช้ครั้งเดียว<input name="code" value={code} disabled={busy} spellCheck={false} onChange={e=>{setCode(e.target.value);setScanned(false);setError('')}} autoComplete="off" required maxLength={24} placeholder="xxxx-xxxx-xxxx-xxxx" className="mt-2 w-full rounded-xl border p-3 font-mono text-lg"/></label>
 <button ref={submit} disabled={busy} className="min-h-12 w-full rounded-xl bg-teal-800 font-bold text-white">{busy?'กำลังเปิดสิทธิ์…':'เปิดใช้เครื่องนี้'}</button>
 {error&&<p role="alert" className="text-red-800">{error}</p>}
 <p className="text-sm text-slate-600">ใช้เครื่องประจำทีมที่ล็อกหน้าจอได้ หากเครื่องหายให้แจ้งศูนย์เพิกถอนทันที</p>
 </form>
}
const shell='bl-patrol-shell-v1'
async function prepare(){
 if(!('serviceWorker' in navigator))throw Error()
 await navigator.serviceWorker.register('/patrol-worker.js',{scope:'/patrol'})
 await navigator.serviceWorker.ready
 const cache=await caches.open(shell)
 if(!navigator.onLine){
  if(!await cache.match('/patrol',{ignoreVary:true}))throw Error()
  return
 }
 // Include the Leaflet lazy chunk before committing the offline entry page.
 await import('./PatrolMap')
 const res=await fetch('/patrol',{cache:'no-store',headers:{Accept:'text/html'}})
 if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))throw Error()
 const doc=new DOMParser().parseFromString(await res.clone().text(),'text/html')
 const assets=(root:Document)=>Array.from(root.querySelectorAll('script[src],link[href]'),n=>n.getAttribute('src')||n.getAttribute('href')||'')
 const files=new Set([...assets(doc),...assets(document),...performance.getEntriesByType('resource').map(e=>e.name)]
  .map(s=>new URL(s,location.origin)).filter(u=>u.origin===location.origin&&u.pathname.startsWith('/_next/static/')&&/\.(js|css|woff2)$/.test(u.pathname)).map(u=>u.href))
 if(!files.size)throw Error()
 for(const file of ['/patrol.webmanifest','/android-chrome-192x192.png','/android-chrome-512x512.png'])files.add(new URL(file,location.origin).href)
 const missing=await Promise.all([...files].map(async url=>await cache.match(url,{ignoreVary:true})?'':url))
 await cache.addAll(missing.filter(Boolean))
 await cache.put('/patrol',res)
 void navigator.storage?.persist?.().catch(()=>false)
}
export function Prepared(){
 const [state,setState]=useState('กำลังเตรียมใช้ออฟไลน์…')
 useEffect(()=>{
  const failed=()=>setState('เก็บข้อมูลไม่ครบ · เปิดออนไลน์แล้วลองใหม่')
  window.addEventListener('field-storage-error',failed)
  void prepare().then(()=>setState('พร้อมใช้ออฟไลน์')).catch(failed)
  return ()=>window.removeEventListener('field-storage-error',failed)
 },[])
 return <span role="status" className="text-sm font-semibold">{state}</span>
}
