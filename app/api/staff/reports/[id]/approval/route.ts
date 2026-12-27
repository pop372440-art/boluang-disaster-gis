import {permitted} from '@/lib/case-access'
import { authenticateStaff, staffErrorResponse } from '@/lib/staff/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const staff = await authenticateStaff(request);
    if(!(staff.role==='executive'||(staff.role==='approver'&&staff.actor.unit)||(staff.role==='operator'&&staff.actor.deputy&&staff.actor.unit)))
      return Response.json({error:'ไม่มีสิทธิ์อนุมัติปิดงาน'},{status:403})
    if(!(await permitted(staff.client,staff.user,[params.id])).has(params.id))return Response.json({error:'ไม่มีสิทธิ์ในงานนี้'},{status:403})
    const payload = await request.json().catch(() => ({})) as { submitted?:string; decision?: string; note?: string };
    const decision = payload.decision;
    const note = String(payload.note || '').trim();
    if (!['approve', 'reject'].includes(decision || '')) {
      return Response.json({ ok: false, error: 'คำสั่งอนุมัติไม่ถูกต้อง' }, { status: 400 });
    }
    if(note&&note.length<3)return Response.json({error:'หมายเหตุอย่างน้อย 3 ตัวอักษร'},{status:400})
    if (note.length > 2000) return Response.json({ ok: false, error: 'หมายเหตุยาวเกิน 2,000 ตัวอักษร' }, { status: 400 });


    if(!payload.submitted||!Number.isFinite(Date.parse(payload.submitted))||(decision==='reject'&&!note))
      return Response.json({error:'ตรวจสอบรุ่นงานและเหตุผลส่งกลับ'},{status:400})
    const {data,error}=await staff.client.rpc('gis_decide_case',{
      case_id:params.id,reviewer:staff.user.id,submitted:payload.submitted,accept:decision==='approve',
      reason:note||'อนุมัติปิดงาน',ip:staff.ipHash,session_key:staff.sessionHash
    })
    if(error)throw error
    if(data!==true)return Response.json({error:'ไม่มีสิทธิ์อนุมัติผลงานนี้ หรือสถานะเปลี่ยนแล้ว'},{status:409})
    return Response.json({ok:true})
  } catch (error) {
    return staffErrorResponse(error);
  }
}

