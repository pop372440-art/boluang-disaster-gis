import {permitted} from '@/lib/case-access'
import { authenticateStaff, staffErrorResponse } from '@/lib/staff/security';
import { decorateStaffReports, STAFF_ACTION_SELECT, STAFF_REPORT_SELECT } from '@/lib/staff/report-data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const staff = await authenticateStaff(request);
    const scope = new URL(request.url).searchParams.get('scope') || 'active';
    let query = staff.client.from('gis_live_reports').select(STAFF_REPORT_SELECT)
      // Confirmed field test, 2026-12-26. Preserve audit history and attachments.
      .neq('id', '9d16b564-1ed4-46d2-ae40-76c0735a4633')
      .order('created_at', { ascending: false }).limit(500);
    if (scope === 'latest') query = query.in('workflow_state',['received','in_progress','pending_approval','closed']);
    else if (scope === 'closed') query = query.eq('workflow_state', 'closed');
    else if (scope === 'pending_approval') query = query.eq('workflow_state', 'pending_approval');
    else query = query.in('workflow_state', ['received', 'in_progress']);

    const { data, error } = await query;
    if (error) throw error;
    const loaded = (data ?? []) as unknown as Array<Record<string, unknown> & { id: string }>;
    const allowed=await permitted(staff.client,staff.user,loaded.map(r=>r.id))
    const reports=loaded.filter(r=>allowed.has(r.id))
    for(const r of reports){
      r.ownSubmission=r.closure_requested_by===staff.user.id||!r.closure_requested_by
      delete r.closure_requested_by
      if(['viewer','executive','admin'].includes(staff.role)){r.reporter_name=null;r.resolved_by=null}
      if(staff.role==='viewer'){r.image_url=null;r.resolved_image_url=null;r.resolved_image_url_2=null;r.description=null;r.action_taken=null;r.approval_note=null}
    }
    const ids = reports.map(report => report.id);
    const actionsResult = ids.length && staff.role!=="viewer"
      ? await staff.client.from('staff_case_actions').select(STAFF_ACTION_SELECT).in('report_id', ids).order('created_at', { ascending: false })
      : { data: [], error: null };
    if (actionsResult.error) throw actionsResult.error;

    return Response.json({
      ok: true,
      scope,
      role: staff.role,
      reports: await decorateStaffReports(staff.client, reports, (actionsResult.data ?? []) as unknown as Array<Record<string, unknown> & { report_id: string }>),
    }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) {
    return staffErrorResponse(error);
  }
}

