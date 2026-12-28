import { authenticateStaff, staffErrorResponse } from '@/lib/staff/security'
import { recoveryUrl } from '@/lib/staff/recovery'

export async function POST(request: Request) {
  try {
    const staff = await authenticateStaff(request, { minimumRole: 'admin' })
    const body = await request.json().catch(() => null)
    const id = body?.userId
    if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
      return Response.json({error:'กรุณาเลือกบัญชีอีกครั้ง'}, {status:400})
    }
    const profile = await staff.client.from('staff_profiles').select('active').eq('user_id',id).maybeSingle()
    if (profile.error) throw profile.error
    if (!profile.data?.active) return Response.json({error:'บัญชีนี้ไม่ได้เปิดใช้งาน'}, {status:409})
    const {data,error} = await staff.client.auth.admin.getUserById(id)
    if(error || !data.user?.email || data.user.email !== body.email)
      return Response.json({error:'กรุณาโหลดรายชื่อใหม่แล้วตรวจสอบอีเมล'}, {status:409})

    const audit = async (action:string) => {
      const result = await staff.client.from('staff_audit_log').insert({
        actor_id:staff.user.id,actor_role:staff.role,action,new_data:{user_id:id},
        ip_hash:staff.ipHash,session_hash:staff.sessionHash,created_at:new Date().toISOString()
      })
      if(result.error) throw result.error
    }
    await audit('staff_recovery_requested')
    const sent = await staff.client.auth.resetPasswordForEmail(data.user.email,{redirectTo:recoveryUrl})
    await audit(sent.error?'staff_recovery_failed':'staff_recovery_accepted')
    if(sent.error) return Response.json({error:sent.error.status===429?'ส่งบ่อยเกินไป โปรดรอสักครู่':'ส่งคำขอไม่ได้ โปรดตรวจการตั้งค่าอีเมลใน Supabase'}, {status:sent.error.status===429?429:502})
    return Response.json({ok:true})
  } catch(error) { return staffErrorResponse(error) }
}
