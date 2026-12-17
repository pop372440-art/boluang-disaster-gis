import {profileImageUrl} from '@/lib/hotspot/brand'
import sharp from 'sharp'
export async function GET(){
 const token=process.env.LINE_CHANNEL_ACCESS_TOKEN
 try{
  const info=await fetch('https://api.line.me/v2/bot/info',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(4000),cache:'no-store'})
  const {pictureUrl}=await info.json()
  const url=profileImageUrl(pictureUrl)
  const res=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'})
  if(!res.ok)throw Error()
  const png=await sharp(Buffer.from(await res.arrayBuffer())).resize(1080,1080,{fit:'contain',background:'white'}).png().toBuffer()
  return new Response(new Uint8Array(png),{headers:{'Content-Type':'image/png','Cache-Control':'public,max-age=3600'}})
 }catch{return new Response(null,{status:503})}
}
