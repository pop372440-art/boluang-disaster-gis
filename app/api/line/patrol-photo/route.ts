import {staffServerClient} from '@/lib/staff/security'
import {verifyImage} from '@/lib/staff/patrol-image'
import sharp from 'sharp'

export const dynamic='force-dynamic'
export async function GET(req:Request){
 const valid=verifyImage(new URL(req.url).searchParams,process.env.LINE_CHANNEL_ACCESS_TOKEN)
 const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, noarchive','X-Content-Type-Options':'nosniff'}
 if(!valid)return new Response(null,{status:404,headers})
 const {data}=await staffServerClient().from('fire_patrols').select('photo').eq('id',valid.id).eq('share_photo',true).single()
 if(!data?.photo)return new Response(null,{status:404,headers})
 const bytes=Buffer.from(data.photo,'base64')
 const image=valid.size==='preview'?await sharp(bytes).resize(480,480,{fit:'inside',withoutEnlargement:true}).jpeg({quality:78}).toBuffer():bytes
 return new Response(new Uint8Array(image),{headers:{...headers,'Content-Type':'image/jpeg','Content-Length':String(image.length)}})
}
