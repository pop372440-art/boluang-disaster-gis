import {history} from '@/lib/gis-history'
import {stages} from '@/lib/gis-dispatch'
import { createHash, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  REPORT_STATUS_SELECT,
  isLegacyTrackingCode,
  isOpaqueTrackingToken,
  normalizeTrackingToken,
  storageObjectPath,
  toPublicReportStatus,
  type ReportStatusRow,
} from '@/lib/report-status/security';
import { takeRateLimit } from '@/lib/report-status/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'Pragma': 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

function json(body: unknown, status: number, extraHeaders: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...NO_STORE_HEADERS, ...extraHeaders } });
}

function requestAddress(request: NextRequest) {
  return request.headers.get('x-real-ip')
    || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown';
}

function fingerprint(value: string) {
  const pepper = process.env.REPORT_STATUS_AUDIT_PEPPER
    || process.env.SUPABASE_SECRET_KEY
    || process.env.SUPABASE_SERVICE_ROLE_KEY
    || 'report-status';
  return createHash('sha256').update(`${pepper}:${value}`).digest('hex').slice(0, 16);
}

function audit(event: Record<string, unknown>) {
  console.info(JSON.stringify({ event: 'public_report_status_lookup', at: new Date().toISOString(), ...event }));
}

function serverClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY
    || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key
    ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;
}

async function signedImageUrl(client: any, value: string | null) {
  const path = storageObjectPath(value);
  if (!path) return null;
  const { data, error } = await client.storage.from('disaster_images').createSignedUrl(path, 300);
  return error ? null : data.signedUrl;
}

export async function POST(request: NextRequest) {
  const requestId = randomUUID();
  const ipHash = fingerprint(requestAddress(request));
  // Municipal and mobile networks commonly share one public IP. Keep abuse protection without
  // blocking a whole office after a few legitimate lookups.
  const ipLimit = takeRateLimit(`ip:${ipHash}`, 30, 10 * 60 * 1000);
  if (!ipLimit.allowed) {
    audit({ requestId, ipHash, result: 'rate_limited', scope: 'ip' });
    return json(
      { ok: false, code: 'RATE_LIMITED', error: 'ลองค้นหาหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่', retryAfterSeconds: ipLimit.retryAfterSeconds },
      429,
      { 'Retry-After': String(ipLimit.retryAfterSeconds) },
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 2048) return json({ ok: false, code: 'INVALID_REQUEST', error: 'คำขอไม่ถูกต้อง' }, 413);

  let body: { token?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, code: 'INVALID_REQUEST', error: 'คำขอไม่ถูกต้อง' }, 400);
  }

  const token = normalizeTrackingToken(body.token);
  const tokenHash = fingerprint(token);
  const allowLegacy = process.env.REPORT_STATUS_ALLOW_LEGACY_CODES === 'true';
  if (!isOpaqueTrackingToken(token) && !(allowLegacy && isLegacyTrackingCode(token))) {
    audit({ requestId, ipHash, tokenHash, result: 'invalid_token' });
    return json({
      ok: false,
      code: 'INVALID_TOKEN_FORMAT',
      error: 'รูปแบบโทเคนไม่ถูกต้อง กรุณาเปิดจาก QR Code หรือคัดลอกโทเคนใหม่ให้ครบทุกตัว',
      receivedLength: token.length,
    }, 400);
  }

  const tokenLimit = takeRateLimit(`token:${ipHash}:${tokenHash}`, 6, 2 * 60 * 1000);
  if (!tokenLimit.allowed) {
    audit({ requestId, ipHash, tokenHash, result: 'rate_limited', scope: 'token' });
    return json(
      { ok: false, code: 'RATE_LIMITED', error: 'ลองค้นหาโทเคนนี้หลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่', retryAfterSeconds: tokenLimit.retryAfterSeconds },
      429,
      { 'Retry-After': String(tokenLimit.retryAfterSeconds) },
    );
  }

  const client = serverClient();
  if (!client) {
    audit({ requestId, ipHash, tokenHash, result: 'configuration_error' });
    return json({ ok: false, code: 'CONFIGURATION_ERROR', error: 'ระบบติดตามยังไม่พร้อมใช้งาน กรุณาลองใหม่ภายหลัง' }, 503);
  }

  const { data, error }:any = await client
    .from('boluang_disaster_reports')
    .select('id,workflow_state,'+REPORT_STATUS_SELECT)
    .eq('tracking_code', token)
    .maybeSingle();

  if (error) {
    audit({ requestId, ipHash, tokenHash, result: 'database_error', code: error.code });
    return json({ ok: false, code: 'DATABASE_ERROR', error: 'ระบบติดตามขัดข้องชั่วคราว กรุณาลองใหม่ภายหลัง' }, 503);
  }
  if(!data && isOpaqueTrackingToken(token)){
    const trial=await client.from('gis_report_trials').select('id,risk_type,village_name,severity_level,created_at').eq('tracking_hash',createHash('sha256').update(token).digest('hex')).maybeSingle()
    const unavailable=()=>json({ok:false,error:'กรุณาลองใหม่อีกครั้ง'},503)
    if(trial.error)return unavailable()
    if(trial.data){
      const latest=await client.from('gis_dispatch_orders').select('department,partners,trial_stage,routing_only,created_at').eq('trial_id',trial.data.id).order('revision',{ascending:false}).limit(1)
      if(latest.error)return unavailable()
      const event=latest.data[0]?.routing_only?undefined:latest.data[0]
      const status=event?stages[event.trial_stage||'assigned']:'รับเรื่องแล้ว'
      const report=toPublicReportStatus({...trial.data,tracking_code:token,status,image_url:null,resolved_image_url:null,resolved_at:event?.trial_stage==='closed'?event.created_at:null},{before:null,after:null,expiresAt:null})
      report.riskType='ข้อมูลทดสอบ · '+report.riskType
      report.publicUpdate='จำลองเท่านั้น ไม่มีการส่งทีมจริง · '+(event?[event.department,...event.partners].join(' / ')+' · '+status:'รอสั่งการ')
      audit({requestId,ipHash,tokenHash,result:'found'})
      const events=await history(client,trial.data.id,true).catch(()=>null)
      return json({ok:true,report:{...report,events,phase:event?.trial_stage||"sent"}},200)
    }
  }
  if (!data) {
    audit({ requestId, ipHash, tokenHash, result: 'not_found' });
    return json({ ok: false, code: 'NOT_FOUND', error: 'ไม่พบคำร้องที่ตรงกับโทเคนนี้ กรุณาเปิด QR Code จากสลิปฉบับล่าสุด' }, 404);
  }

  const [before, after] = await Promise.all([
    signedImageUrl(client, data.image_url),
    String(data.resolved_image_url).includes('/internal-')?null:signedImageUrl(client, data.resolved_image_url),
  ]);
  const hasSignedImage = Boolean(before || after);
  const report = toPublicReportStatus(data as ReportStatusRow, {
    before,
    after,
    expiresAt: hasSignedImage ? new Date(Date.now() + 300_000).toISOString() : null,
  });

  audit({ requestId, ipHash, tokenHash, result: 'found' });
  const events=await history(client,data.id,false).catch(()=>null)
  return json({ ok: true, report:{...report,events,phase:data.workflow_state==="received"?(events?.some(e=>e.title==="มอบหมายแล้ว")?"assigned":events?"sent":"unknown"):data.workflow_state} }, 200);
}
