import {staffServerClient} from '@/lib/staff/security';
import {createHash} from 'node:crypto';

export async function GET(){
 const filename='NOAA20_11122026_0227.xlsx';
 const {data}=await staffServerClient().from('fire_downloads').select('body').eq('filename',filename).single();
 const bytes=Buffer.from(data?.body??'', 'base64');
 if(createHash('sha256').update(bytes).digest('hex')!=='f2f84e296bc9b3e00e12c4f124ab975052ca9fb284010a852890779b170aa6ad')
   return new Response('ไฟล์ยังไม่พร้อม',{status:503});
 return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="'+filename+'"','X-Content-Type-Options':'nosniff'}});
}
