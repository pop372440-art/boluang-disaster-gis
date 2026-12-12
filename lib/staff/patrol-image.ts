import {createHmac,timingSafeEqual} from 'node:crypto'

const lifetime=24*60*60*1000
function sign(id:string,size:string,expires:string,key:string){
 return createHmac('sha256',key).update(['patrol-image-v1',id,size,expires].join(':')).digest('hex')
}

export function imageMessage(id:string,key:string,now=Date.now()){
 const expires=String(now+lifetime)
 function link(size:string){
  const url=new URL('https://boluang-disaster-gis.vercel.app/api/line/patrol-photo')
  url.search=new URLSearchParams({id,size,expires,sig:sign(id,size,expires,key)}).toString()
  return url.href
 }
 return {type:'image',originalContentUrl:link('full'),previewImageUrl:link('preview')}
}

export function verifyImage(params:URLSearchParams,key:string|undefined,now=Date.now()){
 const id=params.get('id')||'',size=params.get('size')||'',expires=params.get('expires')||'',sig=params.get('sig')||''
 if(!key||!/^[a-f0-9-]{36}$/.test(id)||!['preview','full'].includes(size)||!/^\d{13}$/.test(expires)||Number(expires)<=now||!/^\w{64}$/.test(sig))return null
 if(!timingSafeEqual(Buffer.from(sig),Buffer.from(sign(id,size,expires,key))))return null
 return {id,size}
}
