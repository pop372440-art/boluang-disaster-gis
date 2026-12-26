import {createHmac,timingSafeEqual} from 'node:crypto'
export const VIP_ID='529ecb24-150a-4eb8-8d67-9db45876d238'
export function pairingCode(exp:number){
 const secret=process.env.LINE_CHANNEL_SECRET
 if(!secret)throw Error('LINE unavailable')
 return 'VIP-'+exp+'-'+createHmac('sha256',secret).update('report-vip:'+exp).digest('hex').slice(0,32)
}
export function validPair(text:string){
 const exp=Number(/^VIP-(\d{13})-[a-f0-9]{32}$/.exec(text)?.[1])
 return !!process.env.LINE_CHANNEL_SECRET&&exp>Date.now()&&exp<=Date.now()+600000&&timingSafeEqual(Buffer.from(text),Buffer.from(pairingCode(exp)))
}
export async function groupName(id:string){
 if(!/^C[0-9a-f]{32}$/i.test(id))return ''
 const r=await fetch('https://api.line.me/v2/bot/group/'+id+'/summary',{headers:{Authorization:'Bearer '+process.env.LINE_CHANNEL_ACCESS_TOKEN},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4500)})
 const name=r.ok?String((await r.json()).groupName||''):''
 return /^VIP/i.test(name.trim())&&name.includes('บ่อหลวง')?name:''
}