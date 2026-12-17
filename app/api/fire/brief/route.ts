import {cutoff,reportPoints} from '@/lib/hotspot/day-report'
import {dailyKml,workbook} from '@/lib/hotspot/files'
import {thaiTime} from '@/lib/hotspot/record'
import {base} from '@/lib/hotspot/notify'

const escapeText=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export async function GET(request:Request){
 const q=new URL(request.url).searchParams,day=q.get('day')||'',format=q.get('format')||''
 const end=cutoff(day)
 if(!end||!['maps','patrol','xlsx','kml'].includes(format))return new Response(null,{status:400})
 const points=await reportPoints(end)
 if(!points)return new Response('ข้อมูลไม่ครบ กรุณาลองใหม่',{status:503})
 if(!points.length)return new Response('ไม่พบจุดในรอบนี้',{status:404})
 const headers={'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}
 if(format==='xlsx'||format==='kml'){
  const rows=points.map(p=>p.cells),sheet=format==='xlsx'
  return new Response(sheet?new Uint8Array(workbook(rows[0],rows.slice(1))):dailyKml(rows),{headers:{
   ...headers,'Content-Type':sheet?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/vnd.google-earth.kml+xml',
   'Content-Disposition':'attachment; filename="BoLuang-'+day+'.'+format+'"'
  }})
 }
 const maps=format==='maps'
 const items=points.map(p=>{
  const coord=Number(p.cells[3])+','+Number(p.cells[4])
  const url=maps?'https://www.google.com/maps?q='+coord:base+'/patrol?hotspot='+encodeURIComponent(p.id!)
  return {url,label:escapeText(p.village||'รอตรวจแนวเขตหมู่บ้าน'),coord,time:thaiTime(Date.parse(p.observed_at)).replace('T',' ')}
 })
 if(items.length===1)return Response.redirect(items[0].url,302)
 const title=maps?'เลือกจุดเพื่อเปิด Google Maps':'เลือกจุดเพื่อดูภารกิจ'
 const links=items.map((p,i)=>`<a href="${p.url}"><strong>${i+1}. ${p.label}</strong><br>${p.time} น. · ${p.coord}</a>`).join('')
 return new Response(`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
 <style>body{font:16px/1.6 system-ui;background:#f1f6f9;color:#17324d;max-width:540px;margin:auto;padding:20px}h1{font-size:22px}a{display:block;padding:14px;border-radius:12px;background:white;margin:10px 0;color:#075985;text-decoration:none;border:1px solid #cbdde6}</style>
 <h1>${title}</h1>บ่อหลวง · ตัดรอบ ${day} เวลา 07.00 น.<p>จุดดาวเทียมต้องตรวจยืนยัน โปรดตรวจสถานะกับหัวหน้าชุดก่อนออกปฏิบัติงาน</p>${links}</html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"}})
}
