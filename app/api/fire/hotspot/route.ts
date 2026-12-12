import {staffServerClient} from '@/lib/staff/security'
import {kml,workbook} from '@/lib/hotspot/files'
export async function GET(req:Request){
 const params=new URL(req.url).searchParams,id=params.get('id'),format=params.get('format')
 if(!id||!/^([a-f0-9-]{36})$/.test(id)||!['xlsx','kml'].includes(format||''))return new Response(null,{status:400})
 const {data}=await staffServerClient().from('satellite_reports').select('cells').eq('id',id).maybeSingle()
 if(!data)return new Response(null,{status:404})
 const c=data.cells as string[]
 const file=[c[7].replace(/[^a-z0-9]/gi,''),c[1].split('-').reverse().join(''),c[2].replace(':',''),id.slice(0,8)].join('_')
 const sheet=format==='xlsx'
 return new Response(sheet?new Uint8Array(workbook(c)):kml(c),{headers:{'Content-Type':sheet?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/vnd.google-earth.kml+xml','Content-Disposition':'attachment; filename="'+file+'.'+format+'"','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}})
}
