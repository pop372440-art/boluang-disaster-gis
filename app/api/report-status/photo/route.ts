import {signature} from '@/lib/gis-history'
import {staffServerClient} from '@/lib/staff/security'
import {timingSafeEqual} from 'node:crypto'
export async function GET(req:Request){
 const q=new URL(req.url).searchParams,id=q.get('id')||'',expiry=Number(q.get('expires')),sig=q.get('sig')||''
 const deny=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store'}})
 if(!/^[a-f0-9-]{36}$/i.test(id)||!Number.isSafeInteger(expiry)||expiry<Date.now()||!/^[0-9a-f]{64}$/.test(sig)||!timingSafeEqual(Buffer.from(sig),Buffer.from(signature(id,expiry))))return deny()
 const {data}=await staffServerClient().from('gis_progress_notes').select('photo').eq('id',id).single()
 if(!data?.photo)return deny()
 return new Response(new Uint8Array(Buffer.from(data.photo,'base64')),{headers:{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Cache-Control':'private,no-store','Content-Security-Policy':"default-src 'none'; sandbox"}})
}