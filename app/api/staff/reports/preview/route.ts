import {permitted} from '@/lib/case-access'
import {authenticateStaff,staffErrorResponse} from '@/lib/staff/security'
import {storageObjectPath} from '@/lib/report-status/security'
import sharp from 'sharp'
export const runtime='nodejs'
export async function GET(req:Request){
 try{
 const staff=await authenticateStaff(req)
 if(staff.role==='viewer')return new Response(null,{status:403})
 const params=new URL(req.url).searchParams
 const id=params.get('id'),slot=params.get('slot')
 if(!id||!slot||!/^([012])$/.test(slot)||!/^[a-f0-9-]{36}$/i.test(id))return new Response(null,{status:400})
 if(!(await permitted(staff.client,staff.user,[id])).has(id))return new Response(null,{status:403})
 const {data}=await staff.client.from('gis_live_reports').select('image_url,resolved_image_url,resolved_image_url_2').eq('id',id).maybeSingle()
 const path=data&&storageObjectPath([data.image_url,data.resolved_image_url,data.resolved_image_url_2][Number(slot)])
 if(!path)return new Response(null,{status:404})
 const file=await staff.client.storage.from('disaster_images').download(path)
 if(!file.data)return new Response(null,{status:404})
 const img=await sharp(await file.data.arrayBuffer(),{limitInputPixels:50000000}).rotate().resize(192,192,{fit:'cover',withoutEnlargement:true}).jpeg({quality:76}).toBuffer()
 return new Response(new Uint8Array(img),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private,no-store'}})
 }catch(e){return staffErrorResponse(e)}
}
