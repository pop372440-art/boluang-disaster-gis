'use client';
import {rights,type Actor} from '@/lib/case-policy'
import CivicIcon from "@/components/ui/LineIcon";
import FieldMap from './FieldMap'
import { compressImage } from '@/lib/compress-image';
import {useRef} from 'react';
import Progress from './Progress'
import {stages,transitions,departments,suggest,type Order as BaseOrder} from '@/lib/gis-dispatch'
import {Register} from '../executive/FireBrief'
import Devices from './Devices'

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Session } from '@supabase/supabase-js';
import {forgotPassword,confirmRecovery} from './RecoveryActions'
import Swal from 'sweetalert2';
import type { StaffRole } from '@/lib/staff/security';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

const supabase = getBrowserSupabaseClient();

type StaffSession = { actor:Actor; id: string; email: string | null; role: StaffRole; idleTimeoutMinutes: number };
type StaffAction = { id: string; action_kind: string; details: string; actor_role: StaffRole; created_at: string; imageUrls: Array<string | null> };
type StaffReport = {
  id: string; created_at: string; reporter_name: string | null; reporter_role: string | null;
  risk_type: string; severity_level: number | null; description: string | null;
  latitude: number; longitude: number; village_name: string | null; status: string | null;
  ownSubmission?:boolean;review?:boolean;workflow_state: string; resolved_at: string | null; action_taken: string | null;
  resolved_by: string | null; closure_requested_at: string | null;
  approved_at: string | null; approval_note: string | null; beforeImageUrl: string | null;
  resultImageUrl: string | null; resultImageUrl2: string | null; actions: StaffAction[];
};
type AuditEvent = { id: number; report_id: string | null; actor_role: StaffRole | null; action: string; ip_hash: string | null; session_hash: string | null; created_at: string };
type StaffUser = { coordinator:boolean;deputy_from:string|null;deputy_until:string|null; department?:string; user_id: string; role: StaffRole; active: boolean; display_name: string | null; email: string | null };
type DestinationDelivery = { routing_scope: 'all' | 'wildfire' | 'general' | null; status: 'sent' | 'failed'; provider_status: number | null; created_at: string };
type EnvironmentDelivery = { audience: 'staff' | 'public'; notification_kind: 'preliminary' | 'official_confirmed' | 'official_rejected'; status: 'pending' | 'sent' | 'failed' | 'dead'; attempt_count: number; last_error: string | null; sent_at: string | null; destination_deliveries?: DestinationDelivery[] };
type EnvironmentAlert = { id: string; source_kind: string; level: string; status: string; reason: string; village_name: string | null; risk_type: string | null; occurred_at: string; review_note: string | null; created_at: string; public_routing_scope: 'wildfire' | 'general'; environment_notification_outbox?: EnvironmentDelivery[] };
type PortalTab = 'latest' | 'active' | 'pending_approval' | 'closed' | 'environment_alerts' | 'audit' | 'users';

const ROLE_LABELS: Record<StaffRole, string> = { viewer: 'ผู้ดูข้อมูล', operator: 'เจ้าหน้าที่ปฏิบัติ', executive:'ผู้บริหาร', approver: 'หัวหน้าส่วนราชการ', admin: 'ผู้ดูแลระบบ' };
const ACTION_LABELS: Record<string, string> = {
  closure_requested: 'ส่งขออนุมัติปิดงาน', closure_approved: 'อนุมัติปิดงาน',
  closure_rejected: 'ส่งกลับแก้ไข', report_updated: 'แก้ไขรายการ',
  closure_request: 'ส่งผลงาน', closure_approval: 'อนุมัติปิดงาน',
  closure_rejection: 'ส่งกลับแก้ไข', staff_role_changed: 'แก้ไขสิทธิ์เจ้าหน้าที่',
  staff_recovery_requested:'ขอส่งลิงก์ตั้งรหัสใหม่',staff_recovery_accepted:'ระบบรับคำขอส่งลิงก์แล้ว',staff_recovery_failed:'ส่งลิงก์ตั้งรหัสใหม่ไม่สำเร็จ',
  environment_alert_approved: 'อนุมัติข้อเสนอเตือนสิ่งแวดล้อม', environment_alert_rejected: 'ปฏิเสธข้อเสนอเตือนสิ่งแวดล้อม',
  environment_alert_delivery_retry: 'สั่งส่ง LINE ซ้ำหลังระบบขัดข้อง',
};

function canOperate(role: StaffRole) { return ['operator', 'approver', 'admin'].includes(role); }
function canApprove(role: StaffRole) { return ['approver', 'admin'].includes(role); }

export default function StaffPortal() {
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<StaffSession | null>(null);
  useEffect(()=>{
    const param=new URLSearchParams(location.search).has('hotspot')?'hotspot':'mapPoint'
    const id=new URLSearchParams(location.search).get(param)
    if(staff&&staff.role!=='viewer'&&staff.role!=='executive'&&id&&/^[a-f0-9-]{36}$/.test(id))window.location.replace('/patrol?'+param+'='+id)
  },[staff])
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [activeTab, setActiveTab] = useState<PortalTab>('latest');
  const [archiveMode,setArchiveMode]=useState(false)
  const [testing,setTesting]=useState(false)
  const [reports, setReports] = useState<StaffReport[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [environmentAlerts, setEnvironmentAlerts] = useState<EnvironmentAlert[]>([]);
  const [lineDeliveryConfigured, setLineDeliveryConfigured] = useState<boolean | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  useEffect(() => {
    if (!supabase) { setAuthError('Supabase ยังไม่ได้ตั้งค่า'); setLoadingAuth(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoadingAuth(false); });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  const apiFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    if (!session?.access_token) throw new Error('เซสชันหมดอายุ');
    const response = await fetch(path, { ...init, headers: { Authorization: `Bearer ${session.access_token}`, ...(init.headers || {}) } });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload.error || 'ระบบเจ้าหน้าที่ขัดข้อง') as Error & { code?: string };
      error.code = payload.code;
      throw error;
    }
    return payload;
  }, [session?.access_token]);

  useEffect(() => {
    if (!session) { setStaff(null); return; }
    let cancelled = false;
    setLoadingAuth(true);
    apiFetch('/api/staff/session').then(payload => {
      if (cancelled) return;
      setStaff(payload.staff);setActiveTab(payload.staff.role==='admin'?'users':payload.staff.role==='operator'?'active':'latest');
      setAuthError('');
    }).catch(error => { if (!cancelled) { setStaff(null); setAuthError(error.message); } }).finally(() => { if (!cancelled) setLoadingAuth(false); });
    return () => { cancelled = true; };
  }, [session, apiFetch]);

  useEffect(() => {
    if (!staff || !supabase) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void supabase.auth.signOut(); }, staff.idleTimeoutMinutes * 60 * 1000);
    };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    events.forEach(event => window.addEventListener(event, reset, { passive: true }));
    reset();
    return () => { clearTimeout(timer); events.forEach(event => window.removeEventListener(event, reset)); };
  }, [staff]);

  const seq=useRef(0)
  const loadData = useCallback(async () => {
    const id=++seq.current;
    if (!staff) return;
    setLoadingData(true);
    try {
      if (activeTab === 'audit') setAuditEvents((await apiFetch('/api/staff/audit')).events);
      else if (activeTab === 'environment_alerts') {
        const payload = await apiFetch('/api/staff/environment-alerts');
        setEnvironmentAlerts(payload.candidates);
        setLineDeliveryConfigured(Boolean(payload.deliveryConfiguration?.lineChannelAccessToken));
      }
      else if (activeTab === 'users') setStaffUsers((await apiFetch('/api/staff/users')).users);
      else {
        setReports([])
        const payload=await apiFetch('/api/staff/reports?scope='+activeTab)
        if(id===seq.current)setReports(payload.reports)
      }
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'โหลดข้อมูลไม่สำเร็จ', text: error instanceof Error ? error.message : 'กรุณาลองใหม่' });
    } finally { if(id===seq.current)setLoadingData(false); }
  }, [activeTab, apiFetch, staff]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(()=>{
    if(!staff||loadingData||!['latest','active','pending_approval','closed'].includes(activeTab))return
    let live=true,busy=false
    async function sync(){
      if(document.hidden||busy||Swal.isVisible())return
      const id=seq.current
      busy=true
      try{
        const p=await apiFetch('/api/staff/reports?scope='+activeTab)
        if(live&&id===seq.current&&!Swal.isVisible())setReports(p.reports)
      }catch{if(live&&id===seq.current&&!Swal.isVisible())void Swal.fire({toast:true,timer:3500,showConfirmButton:false,icon:'warning',title:'รีเฟรชไม่ได้ กำลังแสดงข้อมูลเดิม'})}
      finally{busy=false}
    }
    const timer=setInterval(sync,60000)
    document.addEventListener('visibilitychange',sync)
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',sync)}
  },[staff,activeTab,apiFetch,loadingData])
  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setIsLoggingIn(true); setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) setPassword('');
    if (error) setAuthError('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    setIsLoggingIn(false);
  };

  const decideClosure = async (report: StaffReport, decision: 'approve' | 'reject') => {
    const result = await Swal.fire({
      icon: decision === 'approve' ? 'question' : 'warning',
      title: decision === 'approve' ? 'ยืนยันอนุมัติปิดงาน' : 'ส่งกลับแก้ไข',
      input: 'textarea', inputValidator:(value:string)=>((decision==='reject'||value.trim())&&value.trim().length<3)?'ระบุเหตุผลอย่างน้อย 3 ตัวอักษร':undefined,inputLabel: 'หมายเหตุการพิจารณา', inputPlaceholder: 'ระบุเหตุผลหรือข้อสั่งการ...',
      showCancelButton: true, confirmButtonText: decision === 'approve' ? 'อนุมัติปิดงาน' : 'ส่งกลับ', cancelButtonText: 'ยกเลิก',
      confirmButtonColor: decision === 'approve' ? '#059669' : '#d97706',
    });
    if (!result.isConfirmed) return;
    try {
      await apiFetch(`/api/staff/reports/${report.id}/approval`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({submitted:report.closure_requested_at, decision, note: result.value || '' }) });
      await Swal.fire({ icon: 'success', title: decision === 'approve' ? 'เสร็จสิ้น' : 'ส่งกลับแล้ว' });
      void loadData();
    } catch (error) { void loadData(); Swal.fire({ icon: 'error', title: 'ดำเนินการไม่สำเร็จ', text: error instanceof Error ? error.message : 'กรุณาลองใหม่' }); }
  };

  const updateStaffRole = async (user: StaffUser, role: StaffRole, active: boolean,extra?:Record<string,unknown>) => {
    if(role==='executive'&&user.role!==role&&!(await Swal.fire({title:'ให้สิทธิ์ผู้บริหารทุกกอง?',text:'สำหรับนายกหรือรองนายกที่ได้รับมอบหมายเท่านั้น บัญชีนี้จะอนุมัติปิดงานได้ทุกกอง',showCancelButton:true,confirmButtonText:'ยืนยัน',cancelButtonText:'ยกเลิก'})).isConfirmed)return
    try {
      await apiFetch('/api/staff/users', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: user.user_id, role, active,...extra }) });
      void loadData();
    } catch (error) { Swal.fire({ icon: 'error', title: 'แก้ไขสิทธิ์ไม่สำเร็จ', text: error instanceof Error ? error.message : 'กรุณาลองใหม่' }); }
  };

  const decideEnvironmentAlert = async (event: EnvironmentAlert, decision: 'approve' | 'reject') => {
    const result = await Swal.fire({
      title: decision === 'approve' ? 'อนุมัติข้อเสนอเตือน?' : 'ปฏิเสธข้อเสนอเตือน?',
      input: 'textarea', inputLabel: 'เหตุผล/หมายเหตุ', inputPlaceholder: 'ระบุหลักฐานที่ตรวจสอบหรือเหตุผล',
      inputValidator: value => value.trim().length >= 3 ? undefined : 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร',
      showCancelButton: true, confirmButtonText: decision === 'approve' ? 'อนุมัติ' : 'ปฏิเสธ', cancelButtonText: 'ยกเลิก',
    });
    if (!result.isConfirmed) return;
    try {
      await apiFetch('/api/staff/environment-alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ candidateId: event.id, decision, note: result.value || '' }) });
      await loadData();
    } catch (error) { Swal.fire({ icon: 'error', title: 'บันทึกการพิจารณาไม่สำเร็จ', text: error instanceof Error ? error.message : 'กรุณาลองใหม่' }); }
  };

  const retryEnvironmentAlert = async (event: EnvironmentAlert) => {
    try {
      const payload = await apiFetch('/api/staff/environment-alerts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retry_delivery', candidateId: event.id }),
      });
      const failed = Number(payload.delivery?.failed || 0);
      await Swal.fire({
        icon: failed ? 'warning' : 'success',
        title: failed ? 'ยังมีรายการส่งไม่สำเร็จ' : 'ส่ง LINE ซ้ำสำเร็จ',
        text: failed ? 'โปรดตรวจสอบสถานะ token และกลุ่มปลายทาง' : `ส่งสำเร็จ ${payload.delivery?.sent || 0} คิว โดยไม่เปลี่ยนสถานะเหตุ`,
      });
      await loadData();
    } catch (error) {
      await Swal.fire({ icon: 'error', title: 'ส่ง LINE ซ้ำไม่สำเร็จ', text: error instanceof Error ? error.message : 'กรุณาลองใหม่' });
      await loadData();
    }
  };

  const visibleTabs = useMemo(() => {
    const tabs: Array<{ id: PortalTab; label: string }> = [
      { id: 'active', label: staff?.role==='operator'?'งานของฉัน':staff?.role==='approver'?'งานในกอง':'งานที่ยังเปิด' }, { id: 'pending_approval', label: 'รออนุมัติ' }, { id: 'closed', label: 'เสร็จสิ้น' }, { id: 'environment_alerts', label: 'แจ้งเหตุและสิ่งแวดล้อม' },
    ];
    if (staff?.role === 'admin') tabs.push({ id: 'audit', label: 'Audit Log' }, { id: 'users', label: 'สิทธิ์เจ้าหน้าที่' });
    return tabs;
  }, [staff?.role]);

  if (loadingAuth) return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-700">กำลังตรวจสอบสิทธิ์...</div>;

  if (!session) return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900">
      <form onSubmit={handleLogin} className="staff-login w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-7 shadow-2xl">
        <div><p className="text-sm font-bold uppercase tracking-[0.2em] text-sky-800">บ่อหลวง GIS · เทศบาลตำบลบ่อหลวง</p><h1 className="mt-2 text-2xl font-black">เข้าสู่ระบบเจ้าหน้าที่</h1><p className="mt-1 text-sm text-slate-700">ใช้อีเมลและรหัสผ่านของบัญชีที่เทศบาลอนุมัติ</p></div>
        {authError ? <p role="alert" className="rounded-lg border border-rose-800 bg-rose-50 p-3 text-sm text-rose-800">{authError}</p> : null}
        <label className="block text-sm font-bold text-slate-700">อีเมล<input type="email" required autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900" /></label>
        <label className="block text-sm font-bold text-slate-700">รหัสผ่าน<input type="password" required autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900" /></label>
        <button type="button" className="block ml-auto text-sm text-teal-800 hover:underline py-2" onClick={()=>void forgotPassword(email)}>ลืมรหัสผ่าน?</button>
        <button disabled={isLoggingIn} className="w-full rounded-xl text-white bg-[#176b68] px-4 py-3 font-bold hover:bg-teal-800 disabled:opacity-60">{isLoggingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}</button>
        <Link href="/" className="block text-center text-sm text-slate-700 hover:text-teal-800">← กลับหน้าหลัก</Link>
      </form>
    </div>
  );

  if (!staff) return <AccessMessage message={authError || 'บัญชีนี้ไม่ได้รับสิทธิ์ใช้งาน'} onLogout={() => supabase?.auth.signOut()} />;

  return (
    <div className="staff-work min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white px-4 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-black">ระบบบริหารจัดการสาธารณภัย</h1><p className="text-sm text-slate-700">{ROLE_LABELS[staff.role]} · {staff.role==='executive'?'ทุกหน่วยงาน':staff.actor.unit||(['approver','operator'].includes(staff.role)?'ยังไม่ระบุสังกัด':'ทุกหน่วยงาน')}{staff.actor.deputy?' · รักษาการ':''}{staff.actor.coordinator?' · ผู้ประสานงานกลาง':''}</p></div><div className="flex flex-wrap gap-2"><Link className="rounded-lg text-white bg-teal-700 px-3 py-2 text-sm" href="/patrol">ลาดตระเวนไฟป่า</Link><Link href="/" className="rounded-lg border border-slate-200 px-3 py-2 text-sm">หน้าหลัก</Link><button onClick={() => supabase?.auth.signOut()} className="rounded-lg border border-rose-700 px-3 py-2 text-sm text-rose-800">ออกจากระบบ</button></div></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        <nav className="queue-head" aria-label="จัดการคำร้อง">
<div><h2 className="text-xl">{testing?'คำร้องทดสอบ':activeTab==='latest'?'คำร้องทั้งหมด':visibleTabs.find(t=>t.id===activeTab)?.label}</h2>
{!testing&&['latest','active','closed','pending_approval'].includes(activeTab)&&<p className="text-slate-600">{staff.role==='executive'?'สั่งการ มอบหมาย และอนุมัติปิดงานทุกกอง':staff.role==='approver'?'มอบหมายงาน ตรวจผลงาน และอนุมัติปิดงาน':staff.role==='operator'?'รับเรื่อง ดำเนินการ และส่งผลงาน':'ติดตามสถานะคำร้อง'}</p>}</div>
<div className="queue-filters">
{testing?<button className="rounded-xl bg-amber-100 px-4" onClick={()=>setTesting(false)}>กลับไปงานจริง</button>:<>
<select aria-label="สถานะคำร้อง" value={activeTab} onChange={e=>{setArchiveMode(false);setActiveTab(e.target.value as PortalTab)}}>
<option value="latest">คำร้องทั้งหมด</option>{visibleTabs.slice(0,3).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
{visibleTabs.slice(3).some(t=>t.id===activeTab)&&<option value={activeTab} disabled>เลือกสถานะ</option>}</select>
<select aria-label="เครื่องมือเจ้าหน้าที่" value={archiveMode?'archive':visibleTabs.slice(3).some(t=>t.id===activeTab)?activeTab:''} onChange={e=>{setArchiveMode(e.target.value==='archive');if(e.target.value==='archive'){setActiveTab('closed')}else if(e.target.value==='trial'){setActiveTab('active');setTesting(true)}else setActiveTab((e.target.value||'latest') as PortalTab)}}>
<option value="">เครื่องมือเจ้าหน้าที่</option>{visibleTabs.slice(3).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}{staff.role==='admin'&&<><option value="trial">ข้อมูลทดสอบ</option><option value="archive">ยกเลิกรายการทดสอบที่ปิดแล้ว</option></>}</select></>}
<button title="รีเฟรช" aria-label="รีเฟรช" className="rounded-xl border border-slate-200 bg-white px-3" onClick={()=>void loadData()}><CivicIcon name="refresh"/></button></div></nav>
        {loadingData ? <p role="status" className="py-12 text-center text-slate-700">กำลังโหลดข้อมูล...</p> : null}
        {!loadingData && activeTab === 'audit' ? <AuditTable events={auditEvents} /> : null}
        {!loadingData && activeTab === 'users' ? <UsersTable reset={user=>void confirmRecovery(user.email!,()=>apiFetch('/api/staff/recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user.user_id,email:user.email})}))} assign={async(user,department)=>{try{await apiFetch('/api/staff/users',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user.user_id,department})});void loadData()}catch{void Swal.fire('บันทึกสังกัดไม่ได้')}}} users={staffUsers} currentUserId={staff.id} onChange={updateStaffRole} /> : null}
        {!loadingData && activeTab === 'environment_alerts' ? <EnvironmentAlerts events={environmentAlerts} role={staff.role} lineDeliveryConfigured={lineDeliveryConfigured} onDecision={decideEnvironmentAlert} onRetry={retryEnvironmentAlert} /> : null}
        {!loadingData && !['environment_alerts', 'audit', 'users'].includes(activeTab) ? <DispatchBoard actor={staff.actor} archiveMode={archiveMode&&staff.role==='admin'&&activeTab==='closed'} trial={testing&&staff.role==='admin'} reload={()=>void loadData()} key={staff.id+':'+staff.role+':'+activeTab+':'+testing} reports={reports} role={staff.role} active={activeTab==='active'||activeTab==='latest'} call={apiFetch} render={(report,assigned)=><ReportCard assigned={assigned} report={report} role={staff.role} onDecision={decideClosure}/>}/> : null}
      <details><summary className="cursor-pointer py-2 text-sm font-semibold text-sky-800">ทะเบียนภาคสนามและรายงานประจำวัน</summary>{staff.role==="admin"&&<><Devices/><VipLink call={apiFetch}/></>}
        {canOperate(staff.role)&&<PatrolLedger call={apiFetch}/>}
        <Link className="block p-3 font-bold underline" href="/admin/daily-report">รายงานประจำวันสำหรับเจ้าหน้าที่</Link>
        {["approver","admin"].includes(staff.role)&&<Register/>}
        <div className="rounded-xl border border-sky-800/60 bg-sky-50 p-4 text-sm leading-5 text-sky-800">ออกจากระบบอัตโนมัติเมื่อไม่มีการใช้งาน {staff.idleTimeoutMinutes} นาที · ตรวจสิทธิ์ตามบทบาททุกครั้ง · ลิงก์รูปภาพมีอายุ 5 นาที</div>
        </details></main>
    </div>
  );
}

function AccessMessage({ message, onLogout }: { message: string; onLogout: () => void }) { return <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900"><div className="max-w-md rounded-2xl border border-rose-800 bg-white p-7 text-center"><h1 className="text-xl font-black">ไม่สามารถเข้า ระบบบริหารจัดการสาธารณภัย</h1><p className="mt-3 text-sm text-rose-800">{message}</p><button onClick={onLogout} className="mt-5 rounded-xl bg-slate-100 px-4 py-2 font-bold">ออกจากระบบ</button></div></div>; }

function ReportCard({ report, role, onDecision,assigned }: {assigned?:boolean|'routed'; report: StaffReport; role: StaffRole; onDecision: (report: StaffReport, decision: 'approve' | 'reject') => void }) {
  const images = [report.beforeImageUrl, report.resultImageUrl, report.resultImageUrl2].map((src,slot)=>({src,slot})).filter(x=>!!x.src);
  return <article className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-slate-500">{new Date(report.created_at).toLocaleString('th-TH')} · {report.village_name}</p><h2 className="mt-1 text-lg font-extrabold">{report.risk_type}</h2><p className="mt-1 text-sm text-slate-700">ระดับ {report.severity_level ?? '-'}</p></div><span className="rounded-full border border-sky-700 bg-sky-50 px-3 py-1 text-sm font-bold text-sky-800">{report.workflow_state==='received'?(assigned==='routed'?'รอรับเรื่อง':assigned?'รอเริ่มงาน':'รอสั่งการ'):report.workflow_state==='pending_approval'?'รออนุมัติปิดงาน':report.workflow_state==='closed'?'ปิดงานแล้ว':'กำลังดำเนินการ'}</span></div><p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">{report.description || 'ไม่มีรายละเอียด'}</p><details open={report.workflow_state==="pending_approval"}><summary className="cursor-pointer py-3 font-bold text-sky-800">รายละเอียดคำร้องและแผนที่ · {images.length} ภาพ</summary><p className="mt-3 text-sm text-slate-700">ผู้แจ้ง: {report.reporter_name || 'ไม่ระบุ'} ({report.reporter_role || '-'})</p><div className="mt-4 grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 md:grid-cols-2"><div><h3 className="mb-2 font-bold">ภาพเหตุการณ์</h3><div className="flex flex-wrap gap-3">{images.length?images.map(({src,slot},index)=><a key={slot} href={src!} target="_blank" rel="noreferrer" className="text-sm text-sky-800"><PreviewPhoto id={report.id} slot={slot} index={index}/>{slot?'ผลดำเนินงาน '+slot:'เมื่อรับแจ้ง'} ↗</a>):'ไม่มีภาพแนบ'}</div></div><FieldMap key={report.id} lat={Number(report.latitude)} lng={Number(report.longitude)} title={report.risk_type+' · '+report.village_name} level={Number(report.severity_level)} active={report.workflow_state!=='closed'}/></div>{report.actions?.length ? <div className="mt-4 border-t border-slate-200 pt-4"><h3 className="text-sm font-bold">ลำดับการดำเนินงาน</h3><ul className="mt-2 space-y-2">{report.actions.map(action => <li key={action.id} className="rounded-lg bg-slate-50 p-3 text-sm leading-5 text-slate-700"><strong>{ACTION_LABELS[action.action_kind] || action.action_kind}</strong> · {ROLE_LABELS[action.actor_role]} · {new Date(action.created_at).toLocaleString('th-TH')}<br />{action.details}<div className="flex flex-wrap gap-3">{action.imageUrls?.map((url,n)=>url?<a className="py-2 text-base text-sky-800 underline" key={n} href={url} target="_blank" rel="noreferrer">ดูภาพขั้นตอนนี้ {n+1}</a>:null)}</div></li>)}</ul></div> : null}</details><div className="flex flex-wrap gap-2">{report.review && report.workflow_state === 'pending_approval' ? <><button onClick={() => onDecision(report, 'approve')} className="rounded-xl text-white bg-emerald-700 px-4 py-2.5 text-sm font-bold">อนุมัติปิดงาน</button><button onClick={() => onDecision(report, 'reject')} className="rounded-xl text-white bg-amber-800 px-4 py-2.5 text-sm font-bold">ส่งกลับ</button></> : null}{role === 'viewer' ? <span className="text-sm text-slate-500">สิทธิ์ดูข้อมูลเท่านั้น</span> : null}</div></article>;
}

function EnvironmentAlerts({ events, role, lineDeliveryConfigured, onDecision, onRetry }: { events: EnvironmentAlert[]; role: StaffRole; lineDeliveryConfigured: boolean | null; onDecision: (event: EnvironmentAlert, decision: 'approve' | 'reject') => void; onRetry: (event: EnvironmentAlert) => void }) {
  return <section className="space-y-4" aria-labelledby="environment-alerts-title">
    <div className="rounded-2xl border border-violet-700/50 bg-violet-50 p-5"><h2 id="environment-alerts-title" className="text-lg font-black">เหตุจากประชาชน ดาวเทียม และประวัติการตรวจสอบ</h2><p className="mt-2 text-sm leading-6 text-slate-700">เหตุไฟป่าและ Hotspot ส่งไปกลุ่มสิงห์ไฟ ส่วนเหตุประเภทอื่นส่งไปเครือข่ายแจ้งเตือนเพียงกลุ่มเดียว กลุ่มเจ้าหน้าที่ใช้เฉพาะการยกระดับวิกฤต โดยทุกเหตุยังติดตามและตรวจสอบย้อนหลังได้ใน ระบบบริหารจัดการสาธารณภัย</p></div>
    {lineDeliveryConfigured === false ? <div role="alert" className="rounded-2xl border border-rose-700 bg-rose-50 p-4 text-sm leading-6 text-rose-800"><strong>การส่ง LINE ของ deployment นี้ยังไม่พร้อม:</strong> ไม่พบ LINE_CHANNEL_ACCESS_TOKEN รายงานยังถูกบันทึกและเข้าคิว แต่จะส่งไม่ได้จนกว่าจะตั้งค่า Environment Variable และ Redeploy</div> : null}
    {events.length ? events.map(event => {
      const preliminary = (event.environment_notification_outbox ?? []).filter(item => item.notification_kind === 'preliminary');
      return <article key={event.id} className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-slate-500">{new Date(event.occurred_at).toLocaleString('th-TH')} · {event.village_name || 'ตำบลบ่อหลวง'} · {event.source_kind}</p><h3 className="mt-1 text-lg font-extrabold">{event.risk_type || 'สิ่งแวดล้อม'} · {event.level}</h3></div><span className={`rounded-full px-3 py-1 text-sm font-black ${event.status === 'proposed' ? 'bg-amber-500/15 text-amber-800' : event.status === 'approved' ? 'bg-emerald-500/15 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{event.status}</span></div>
        <p className="mt-3 text-sm text-slate-700">{event.reason || 'ไม่มีเหตุผลประกอบ'}</p>
        {preliminary.length ? <LineDestinationStatuses event={event} deliveries={preliminary} /> : null}
        {lineDeliveryConfigured && preliminary.some(item => ['failed', 'dead'].includes(item.status) && !/429|monthly limit/i.test(item.last_error || '')) && canApprove(role) ? <button onClick={() => onRetry(event)} className="mt-3 rounded-xl border border-sky-600 bg-sky-50 px-4 py-2.5 text-sm font-bold text-sky-800">ส่ง LINE ซ้ำ — ไม่เปลี่ยนสถานะเหตุ</button> : null}
        {event.review_note ? <p className="mt-3 text-sm text-slate-500">หมายเหตุผู้พิจารณา: {event.review_note}</p> : null}
        {event.status === 'proposed' ? <div className="mt-4 flex flex-wrap gap-2">{canApprove(role) ? <><button onClick={() => onDecision(event, 'approve')} className="rounded-xl text-white bg-emerald-700 px-4 py-2.5 text-sm font-bold">บันทึกผลตรวจสอบ: ยืนยันเหตุ</button><button onClick={() => onDecision(event, 'reject')} className="rounded-xl text-white bg-rose-700 px-4 py-2.5 text-sm font-bold">บันทึกผลตรวจสอบ: ยกเลิกข้อมูล</button></> : <span className="text-sm text-slate-500">ต้องใช้สิทธิ์ approver หรือ admin</span>}</div> : null}
      </article>;
    }) : <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-700">ยังไม่มีข้อเสนอเตือนหรือประวัติการอนุมัติ</p>}
  </section>;
}

function LineDestinationStatuses({ event, deliveries }: { event: EnvironmentAlert; deliveries: EnvironmentDelivery[] }) {
  const hasStaffDelivery = deliveries.some(item => item.audience === 'staff');
  const destinations = [
    { key: 'all' as const, audience: 'staff' as const, label: 'กลุ่มเจ้าหน้าที่ (Escalation)', expected: hasStaffDelivery },
    { key: 'wildfire' as const, audience: 'public' as const, label: 'กลุ่มสิงห์ไฟ', expected: event.public_routing_scope === 'wildfire' },
    { key: 'general' as const, audience: 'public' as const, label: 'เครือข่ายแจ้งเตือน', expected: event.public_routing_scope === 'general' },
  ];
  return <div className="mt-3 flex flex-wrap gap-2" aria-label="สถานะส่ง LINE แยกรายกลุ่ม">{destinations.map(destination => {
    const outbox = deliveries.find(item => item.audience === destination.audience);
    const attempts = (outbox?.destination_deliveries ?? [])
      .filter(item => item.routing_scope === destination.key)
      .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at));
    const latest = attempts[0];
    const status: 'pending' | 'sent' | 'failed' | 'dead' | undefined = latest
      ? latest.status
      : destination.expected ? outbox?.status : undefined;
    const quotaExceeded = /429|monthly limit/i.test(outbox?.last_error || '') || latest?.provider_status === 429;
    const stateLabel = !destination.expected
      ? destination.audience === 'staff' ? 'ติดตามใน Portal' : 'ไม่ส่งตามประเภทเหตุ'
      : quotaExceeded ? 'โควตา LINE เต็ม—หยุด retry' : status === 'sent' ? 'ส่งแล้ว' : status === 'pending' ? 'รอส่ง' : status === 'dead' ? 'หยุด retry' : 'ส่งไม่สำเร็จ';
    const color = !destination.expected ? 'border-slate-200 bg-slate-50 text-slate-700' : status === 'sent' ? 'border-emerald-700 bg-emerald-50 text-emerald-800' : status === 'pending' ? 'border-amber-700 bg-amber-50 text-amber-800' : 'border-rose-700 bg-rose-50 text-rose-800';
    const title = latest?.provider_status ? `LINE HTTP ${latest.provider_status}` : outbox?.last_error || undefined;
    return <span key={destination.key} title={title} className={`rounded-full border px-3 py-1 text-sm font-bold ${color}`}>{destination.label}: {stateLabel}</span>;
  })}</div>;
}

function AuditTable({ events }: { events: AuditEvent[] }) { return <div className="overflow-x-auto rounded-2xl border border-slate-200"><table className="min-w-full divide-y divide-slate-200 text-left text-sm"><thead className="bg-white"><tr><th className="p-3">เวลา</th><th className="p-3">เหตุการณ์</th><th className="p-3">บทบาท</th><th>ขอบเขตงานแจ้งเหตุ</th><th className="p-3">Report</th><th className="p-3">IP/Session fingerprint</th></tr></thead><tbody className="divide-y divide-slate-200 bg-slate-50">{events.map(event => <tr key={event.id}><td className="p-3">{new Date(event.created_at).toLocaleString('th-TH')}</td><td className="p-3">{ACTION_LABELS[event.action] || event.action}</td><td className="p-3">{event.actor_role ? ROLE_LABELS[event.actor_role] : '-'}</td><td className="p-3 font-mono text-sm">{event.report_id}</td><td className="p-3 font-mono text-sm">{event.ip_hash || '-'} / {event.session_hash || '-'}</td></tr>)}</tbody></table></div>; }

function UsersTable({ users, currentUserId, onChange,assign,reset }: {reset:(user:StaffUser)=>void;assign:(u:StaffUser,d:string)=>void; users: StaffUser[]; currentUserId: string; onChange: (user: StaffUser, role: StaffRole, active: boolean,extra?:Record<string,unknown>) => void }) { return <div className="overflow-x-auto rounded-2xl border border-slate-200"><table className="min-w-full divide-y divide-slate-200 text-left text-sm"><thead className="bg-white"><tr><th className="p-3">บัญชี</th><th className="p-3">บทบาท</th><th>หน่วยงาน</th><th>สิทธิ์เสริม</th><th className="p-3">สถานะ</th><th className="p-3">รหัสผ่าน</th></tr></thead><tbody className="divide-y divide-slate-200 bg-slate-50">{users.map(user => <tr key={user.user_id}><td className="p-3">{user.email || user.display_name || user.user_id}{user.user_id === currentUserId ? ' (คุณ)' : ''}</td><td className="p-3"><select disabled={user.user_id === currentUserId} value={user.role} onChange={event => onChange(user, event.target.value as StaffRole, user.active)} className="rounded-lg border border-slate-200 bg-white p-2">{Object.entries(ROLE_LABELS).map(([role, label]) => <option key={role} value={role}>{label}</option>)}</select></td><td><select className="rounded-lg bg-slate-50 p-3" disabled={user.role==="executive"||user.role==="admin"||user.user_id===currentUserId} value={user.role==="executive"?"":user.department||""} onChange={e=>assign(user,e.target.value)}><option value="" disabled={user.role==='approver'||user.role==='operator'}>{user.role==='approver'||user.role==='operator'?'เลือกสังกัด':'ทุกหน่วยงาน'}</option>{departments.map(d=><option key={d}>{d}</option>)}</select></td><td>
{user.role==='approver'&&user.department?<label><input type="checkbox" checked={user.coordinator} onChange={e=>onChange(user,user.role,user.active,{coordinator:e.target.checked})}/> ประสานงานกลาง{user.department==='สำนักปลัดเทศบาล'&&<small className="block text-teal-800">อนุมัติรวมงานป้องกันฯ</small>}</label>:user.role==='operator'&&user.department?<details><summary>รักษาการอนุมัติ</summary>
{user.deputy_until&&<p>{new Date(user.deputy_from!).toLocaleString('th-TH')} – {new Date(user.deputy_until).toLocaleString('th-TH')}</p>}
<form onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);onChange(user,user.role,user.active,{from:d.get('from')+':00+07:00',until:d.get('until')+':00+07:00'})}}>
<label>เริ่ม (เวลาไทย)<input type="datetime-local" name="from" required/></label><label>สิ้นสุด<input type="datetime-local" name="until" required/></label><button className="p-2 text-teal-800">บันทึก</button>
<button type="button" onClick={()=>onChange(user,user.role,user.active,{from:null,until:null})}>ยกเลิกรักษาการ</button></form></details>:user.role==='executive'?'อนุมัติทุกกอง':user.role==='approver'?'กรุณาระบุสังกัดก่อนอนุมัติ':'—'}
</td><td className="p-3"><label className="flex items-center gap-2"><input type="checkbox" disabled={user.user_id === currentUserId} checked={user.active} onChange={event => onChange(user, user.role, event.target.checked)} /> เปิดใช้งาน</label></td><td className="p-2"><button type="button" disabled={!user.active||!user.email} onClick={()=>reset(user)} title="ส่งลิงก์ตั้งรหัสผ่านใหม่" aria-label={'ส่งลิงก์ตั้งรหัสผ่านใหม่ให้ '+(user.email||user.display_name||'บัญชีนี้')} className="inline-flex items-center gap-2 min-h-11 px-3 text-teal-800 whitespace-nowrap hover:bg-slate-100 disabled:opacity-40"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="16" cy="8" r="5"/><path d="M12.5 11.5 3 21h5v-3h3v-3l3-3"/></svg>ส่งลิงก์</button></td></tr>)}</tbody></table></div>; }

type VolunteerRow={id:string;label:string}
type Duty={moo:number;started_at:string;ended_at:string;members:VolunteerRow[]}
type DailyRow={id:string;area:string;leader:string;team_size:number;occurred_at:string;result:string;obstacles:string;damage_rai:number|null;lat:number;lng:number;patrol_shifts:Duty|null}
function PatrolLedger({call}:{call:(url:string,init?:RequestInit)=>Promise<Record<string,unknown>>}){
 const [day,setDay]=useState(()=>new Date(Date.now()+25200000).toISOString().slice(0,10))
 const [rows,setRows]=useState<DailyRow[]|null>(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const path='/api/staff/patrol?'
 const stamp=(d:string)=>new Date(d).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'})
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(e){setError(e instanceof Error?e.message:'โหลดไม่ได้')}finally{setBusy(false)}}
 async function daily(){
  setRows(null)
  const all:DailyRow[]=[]
  for(;;){const part=(await call(path+'day='+day+'&skip='+all.length)).rows as DailyRow[]
   all.push(...part);if(part.length<100)break}
  setRows(all)
 }
 async function show(id:string,index=-1){
  const d=await call(path+(index<0?'photo='+id:'album='+id+'&index='+index))
  if(!d.photo){await Swal.fire('ไม่มีภาพแยกลำดับนี้');return}
  await Swal.fire({imageUrl:'data:image/jpeg;base64,'+d.photo,confirmButtonText:'ปิด'})
 }
 return <details className="my-4 rounded-xl bg-white p-5 text-slate-900">
 <summary className="cursor-pointer text-lg font-bold">ทะเบียนลาดตระเวนรายวันและคลังภาพ</summary>
 <fieldset disabled={busy} className="mt-4 space-y-4 [&_button]:rounded-lg [&_button]:bg-teal-800 [&_button]:px-3 [&_button]:py-2 [&_button]:text-white">

 <input className="mr-3 rounded border p-2" type="date" value={day} onChange={e=>{setDay(e.target.value);setRows(null)}}/>
 <button disabled={!day} onClick={()=>run(daily)}>ดูรายงานตามวันเกิดเหตุ (ไทย)</button>
 {rows&&<><p className="font-bold">ภารกิจ {rows.length} รายการ · อาสาในทะเบียน {new Set(rows.flatMap(r=>r.patrol_shifts?.members.map(m=>m.id)??[])).size} คน · ขาดรายชื่อ {rows.filter(r=>!r.patrol_shifts).length} ภารกิจ</p>
 {rows.map(r=><article key={r.id} className="space-y-2 rounded-lg border p-4">
 <h3 className="font-bold">{stamp(r.occurred_at)} · {r.area} · {r.team_size} นาย</h3>
 <p>ผู้รายงาน {r.leader} · {r.result} · เสียหาย {r.damage_rai??'ไม่ระบุ'} ไร่</p>
 <p>อุปสรรค {r.obstacles||'ไม่ระบุ'} · พิกัด {r.lat}, {r.lng}</p>
 {r.patrol_shifts?<><p>ชุดหมู่ {r.patrol_shifts.moo} · {stamp(r.patrol_shifts.started_at)} ถึง {stamp(r.patrol_shifts.ended_at)}</p><p>{r.patrol_shifts.members.map(m=>m.label).join(' · ')}</p></>:<p className="text-amber-800">ยังไม่มีรายชื่อและเวลารายบุคคล</p>}
 <div className="flex flex-wrap gap-2"><button onClick={()=>run(()=>show(r.id))}>ดูภาพรายงาน</button>{[0,1,2,3,4].map(i=><button key={i} onClick={()=>run(()=>show(r.id,i))}>ภาพแยก {i+1}</button>)}</div>
 <small>เลขภารกิจ {r.id}</small></article>)}</>}
 </fieldset>{busy&&<p>กำลังดำเนินการ…</p>}{error&&<p role="alert" className="text-red-700">{error}</p>}</details>
}

function VipLink({call}:{call:(url:string,init:RequestInit)=>Promise<{status:string,code?:string}>}){
 const [info,set]=useState<{status:string,code?:string}>()
 return <details className="rounded-xl bg-white p-4 text-slate-800" onToggle={e=>{if(!e.currentTarget.open)set(undefined)}}>
 <summary className="cursor-pointer font-bold">LINE VIP · รับแจ้งปัญหาชุมชน</summary>
 <button className="my-3 rounded-lg bg-teal-800 px-4 py-3 text-white" onClick={async()=>{try{set(await call('/api/staff/report-vip',{method:'POST'}))}catch{set({status:'ตรวจสอบไม่ได้ กรุณาตรวจการเชื่อมต่อ LINE'})}}}>ตรวจสอบ / เชื่อมกลุ่ม VIP</button>
 <p aria-live="polite">{info?.status}</p>
 {info?.code&&<button className="my-2 break-all rounded-lg bg-teal-50 p-3 text-left" onClick={async()=>{try{await navigator.clipboard.writeText(info.code!);set({...info,status:'คัดลอกแล้ว ส่งเฉพาะในกลุ่ม VIP แล้วกดตรวจสอบอีกครั้ง'})}catch{set({...info,status:'กรุณาคัดลอกรหัสด้วยตนเอง'})}}}>คัดลอกรหัส · {info.code}</button>}
 </details>
}

type Order=BaseOrder & {routing_only?:boolean}
type Trial=Pick<StaffReport,'id'|'village_name'|'description'|'reporter_role'|'created_at'|'severity_level'|'risk_type'>
function DispatchBoard({actor,archiveMode,trial,reports,role,active,call,render,reload}:{actor:Actor;archiveMode:boolean;trial:boolean;reload:()=>void;reports:StaffReport[],role:StaffRole,active:boolean,call:(url:string,init:RequestInit)=>Promise<any>,render:(r:StaffReport,assigned?:boolean|'routed')=>React.ReactNode}){
 const [term,setTerm]=useState('')
 const [filter,select]=useState('ทั้งหมด'),[tests,setTests]=useState<Trial[]>([])
 const [notes,setNotes]=useState<{report_id:string;message:string;created_at:string;assigned:boolean;mine:boolean;department:string}[]>([])
 const [orders,setOrders]=useState<Record<string,Order[]>>({}),[version,refresh]=useState(0),[busy,wait]=useState(true),[error,fail]=useState('')
 useEffect(()=>{
  let live=true
  fail('')
  call('/api/staff/dispatch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list',trial,ids:reports.map(r=>r.id)})}).then(res=>{
   if(!live)return
   const map:Record<string,Order[]>={}
   for(const x of res.orders)(map[x.trial_id||x.report_id]??=[]).push(x)
   setNotes(res.instructions||[]);setOrders(map);setTests(res.tests)
  }).catch(()=>{if(live)fail('โหลดข้อมูลสั่งการไม่ได้ กรุณารีเฟรช')}).finally(()=>{if(live)wait(false)})
  return ()=>{live=false}
 },[trial,version,reports,call])
 async function submit(body:Record<string,unknown>){
  try{await call('/api/staff/dispatch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,trial})});if(body.action==="archiveTest")reload();select('ทั้งหมด');refresh(v=>v+1)}
  catch(e){await Swal.fire({icon:'error',text:e instanceof Error?e.message:'บันทึกไม่ได้'})}
 }
 const all:Trial[]=trial?tests:reports
 function match(r:Trial,k:string){
  const last=orders[r.id]?.[0]
  if(k==='เกิน 72 ชม.')return overdue(r)
  if(k==='เร่งด่วน')return Number(r.severity_level)>=4&&statusOf(r)!=='closed'
  return k==='ทั้งหมด'||(k==='รอสั่งการ'&&!last&&statusOf(r)==='received')||(last?last.department===k||last.partners.includes(k):suggest(r.risk_type)===k)
 }
 const statusOf=(r:Trial)=>trial?orders[r.id]?.[0]?.trial_stage||'received':(r as StaffReport).workflow_state
 const overdue=(r:Trial)=>!['closed'].includes(statusOf(r))&&Date.now()-Date.parse(r.created_at)>72*3600000
 const shown=all.filter(r=>match(r,filter)&&[r.risk_type,r.village_name,r.id].join(' ').toLowerCase().includes(term.trim().toLowerCase())).sort((a,b)=>Number(statusOf(a)==='closed')-Number(statusOf(b)==='closed'))
 return <section aria-label="รายการแจ้งเหตุ" className="space-y-4">

 {archiveMode&&<p className="rounded-xl bg-amber-100 p-3 text-amber-900">เลือกเฉพาะคำร้องทดสอบที่ปิดแล้ว ตรวจสอบรหัสก่อนยืนยัน · เลือกคำร้องทั้งหมดเพื่อออก</p>}
 {trial&&<p className="rounded-xl bg-amber-300 p-3 font-bold text-black">ข้อมูลทดสอบ · ห้ามออกปฏิบัติการ · ไม่ส่ง LINE</p>}
 {busy?<p>กำลังโหลด…</p>:error?<><p>{error}</p>{!trial&&reports.map(r=><div key={r.id}>{render(r)}</div>)}</>:<>
 <p className="queue-summary" aria-live="polite">{shown.length} รายการ{all.length>=500?' (จาก 500 รายการล่าสุด)':''} · รออนุมัติ {shown.filter(r=>['pending','pending_approval'].includes(statusOf(r))).length} · ปิดแล้ว {shown.filter(r=>statusOf(r)==='closed').length} · เกิน 72 ชม. {shown.filter(overdue).length}</p>
 <div className="queue-search"><label className="case-search"><CivicIcon name="search"/><input type="search" aria-label="ค้นหาคำร้อง" placeholder="ค้นหาประเภทเหตุ หมู่บ้าน หรือรหัส" value={term} onChange={e=>setTerm(e.target.value)}/></label><select aria-label="กรองรายการคำร้อง" className="max-w-full rounded-xl border border-slate-200 bg-slate-50 p-3" value={filter} onChange={e=>select(e.target.value)}>{['ทั้งหมด',...(active?['รอสั่งการ','เร่งด่วน','เกิน 72 ชม.']:[]),...departments,'รอจำแนก'].map(k=><option value={k} key={k}>{k} · {all.filter(r=>match(r,k)).length}</option>)}</select></div>
 {!shown.length&&<p>ไม่พบรายการ</p>}
 {shown.map(r=>{
 const history=orders[r.id]||[],last=history[0]
 const caps=rights(actor,last?.department||suggest(r.risk_type),(r as StaffReport).ownSubmission?'me':'other','me')
 const appointed=notes.find(n=>n.report_id===r.id&&n.assigned&&n.department===actor.unit)
 const open=statusOf(r)!=='closed'
 const canRoute=!trial&&caps.route&&statusOf(r)==='received'&&(!last||last.routing_only)
 return <article key={r.id} className="queue-card rounded-2xl border border-slate-200 bg-white p-4">
 {active&&!['closed','pending','pending_approval'].includes(statusOf(r))&&(trial||(caps.work&&(role!=='operator'||!appointed||appointed.mine)))&&<Actions key={r.id+'-'+(last?.revision||0)+'-'+(trial?last?.trial_stage:(r as StaffReport).workflow_state)} r={r} last={last} state={trial?last?.trial_stage||'received':(r as StaffReport).workflow_state} approve={trial||caps.work} trial={trial} call={call} done={()=>trial?refresh(v=>v+1):reload()}/>}
<strong className="text-[#093f70]">#{r.id.slice(-8).toUpperCase()}</strong>
 {trial?<div className="space-y-2 p-3"><b>นายทดสอบ · {r.reporter_role}</b><p>{r.risk_type} · {r.village_name} · ระดับ {r.severity_level}</p><p className="whitespace-pre-wrap break-words">{r.description}</p></div>:render({...r as StaffReport,review:!!last&&caps.review},last?.routing_only?'routed':!!last)}
 {(last||statusOf(r)!=='closed')&&<p className="queue-unit">{last?(last.routing_only?'ส่งต่อแล้ว รอรับเรื่อง · ':'หน่วยงานรับผิดชอบ · ')+[last.department,...last.partners].join(' + '):'หน่วยงานที่แนะนำ · '+suggest(r.risk_type)}</p>}
 <div className={'queue-due rounded-lg p-3 text-sm '+(overdue(r)?'bg-rose-50 text-rose-800':'bg-teal-50 text-teal-800')}><b>SLA · </b>{statusOf(r)==='closed'?'ปิดงานแล้ว':overdue(r)?'เกิน 72 ชั่วโมง':'ครบ 72 ชั่วโมง '+new Date(Date.parse(r.created_at)+72*3600000).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})}</div>

 {trial&&last&&last.trial_stage==="pending"&&<div className="my-3 space-y-3"><strong>ทดสอบ · {stages[last.trial_stage||'assigned']}</strong>
 {transitions(last.trial_stage||'assigned').filter(stage=>['closed','returned'].includes(stage)?canApprove(role):role!=='viewer').map(stage=><button className="block rounded-lg text-white bg-teal-700 p-3" key={stage} onClick={async()=>{
 if(stage==='working'){await submit({action:'stage',id:r.id,stage,note:'เริ่มดำเนินการ',revision:last.revision+1});return}
 const result=await Swal.fire({title:'จำลอง · '+stages[stage],input:'textarea',inputPlaceholder:'ระบุผลดำเนินการหรือเหตุผล',inputAttributes:{maxlength:'500'},showCancelButton:true,confirmButtonText:'ยืนยัน',cancelButtonText:'ยกเลิก',inputValidator:v=>v.trim()?undefined:'กรุณาระบุรายละเอียด'})
 if(result.isConfirmed)await submit({action:'stage',id:r.id,stage,note:result.value,revision:last.revision+1})
 }}>{stage==='closed'?'อนุมัติปิดงาน':stage==='pending'?'ส่งผลงาน':stage==='working'?'เริ่มดำเนินการ':stages[stage]}</button>)}</div>}

 {!trial&&open&&<div className="flex flex-wrap gap-2">
 {canRoute&&<button className="rounded-lg bg-blue-50 text-blue-900 px-3 py-2" onClick={async()=>{
 const answer=await Swal.fire({title:'มอบหมายหน่วยงาน',input:'select',inputOptions:Object.fromEntries(departments.map(d=>[d,d])),inputPlaceholder:'เลือกกองเจ้าภาพ',showCancelButton:true,confirmButtonText:'มอบหมาย',cancelButtonText:'ยกเลิก'})
 if(answer.isConfirmed&&answer.value)await submit({action:'route',id:r.id,revision:(last?.revision||0)+1,department:answer.value,partners:[],instruction:'ส่งต่อหน่วยงานเพื่อรับเรื่อง'})
 }}>มอบหมายกอง</button>}
 {caps.assign&&departments.includes(last?.department||suggest(r.risk_type))&&statusOf(r)!=='pending_approval'&&<button className="rounded-lg bg-teal-50 px-3 py-2 text-teal-900" onClick={async()=>{
 try{
 const roster=await call('/api/staff/dispatch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'roster',id:r.id})})
 if(!roster.people.length){void Swal.fire('ยังไม่มีเจ้าหน้าที่ในกองนี้');return}
 const pick=await Swal.fire({title:'มอบหมายเจ้าหน้าที่',input:'select',inputOptions:Object.fromEntries(roster.people.map((p:{uid:string;label:string})=>[p.uid,p.label])),inputPlaceholder:'เลือกผู้รับผิดชอบ',showCancelButton:true,confirmButtonText:'มอบหมาย',cancelButtonText:'ยกเลิก'})
 if(pick.isConfirmed&&pick.value)await submit({action:'delegate',id:r.id,assignee:pick.value})
 }catch{void Swal.fire('โหลดรายชื่อไม่ได้')}
 }}>มอบหมายเจ้าหน้าที่</button>}
 {caps.direct&&<button className="rounded-lg bg-amber-50 text-amber-900 px-3 py-2" onClick={async()=>{
 const answer=await Swal.fire({title:'สั่งการ / เร่งรัด',input:'textarea',inputLabel:'ข้อความภายในเท่านั้น',inputAttributes:{maxlength:'500'},showCancelButton:true,confirmButtonText:'บันทึก',cancelButtonText:'ยกเลิก'})
 if(answer.isConfirmed&&answer.value?.trim())await submit({action:'direct',id:r.id,message:answer.value})
 }}>สั่งการ / เร่งรัด</button>}</div>}
 {notes.filter(n=>n.report_id===r.id).map((n,i)=><p className="rounded-lg bg-amber-50 p-3 break-words" key={i}>ข้อสั่งการภายใน · {new Date(n.created_at).toLocaleString('th-TH')} · {n.message}</p>)}
 {role!=='viewer'&&<Progress id={r.id} trial={trial} call={call} edit={false}/>}
 {archiveMode&&!trial&&role==='admin'&&statusOf(r)==='closed'&&<details className="mt-3"><summary className="cursor-pointer text-slate-700">จัดการรายการทดสอบ</summary><button type="button" className="mt-2 rounded-xl border border-rose-400 p-3 text-rose-800" onClick={async()=>{
 const suffix=r.id.slice(-6)
 const result=await Swal.fire({icon:'warning',title:'ยกเลิกรายการทดสอบนี้?',text:'เฉพาะงานทดสอบเท่านั้น รายการจะหายจากงานจริงและสถิติ ประวัติยังอยู่ พิมพ์ '+suffix+' เพื่อยืนยัน',input:'text',showCancelButton:true,cancelButtonText:'กลับ',confirmButtonText:'ยืนยันยกเลิกรายการทดสอบ',inputValidator:(v:string)=>v.trim()===suffix?undefined:'เลขท้ายไม่ตรงกัน'})
 if(result.isConfirmed)await submit({action:'archiveTest',id:r.id,confirm:suffix})
 }}>ยกเลิกรายการทดสอบ</button></details>}
 {trial&&role==='admin'&&<button className="mt-3 text-rose-800" onClick={()=>{if(confirm('ลบข้อมูลทดสอบนี้และประวัติจำลองทั้งหมดของรายการนี้?'))void submit({action:'clear',id:r.id})}}>ลบรายการทดสอบนี้</button>}
 </article>
 })}
 </>}
 </section>
}

function PreviewPhoto({id,slot,index}:{id:string;slot:number;index:number}){
 const ref=useRef<HTMLSpanElement>(null)
 const [url,setUrl]=useState('')
 useEffect(()=>{
   let object='',live=true
   setUrl('')
   const observer=new IntersectionObserver(entries=>{
     if(!entries.some(x=>x.isIntersecting))return
     observer.disconnect()
     void (async()=>{
       const token=(await supabase?.auth.getSession())?.data.session?.access_token
       if(!live||!token)return
       const res=await fetch('/api/staff/reports/preview?id='+encodeURIComponent(id)+'&slot='+slot,{headers:{Authorization:'Bearer '+token},cache:'no-store'})
       if(!res.ok)return
       const blob=await res.blob()
       if(live){object=URL.createObjectURL(blob);setUrl(object)}
     })().catch(()=>{})
   })
   if(ref.current)observer.observe(ref.current)
   return ()=>{live=false;observer.disconnect();if(object)URL.revokeObjectURL(object)}
 },[id,slot])
 return <span ref={ref} className="grid h-24 w-24 place-items-center rounded-lg border border-slate-200 text-sm">{url?<img src={url} alt={'ภาพประกอบ '+(index+1)} className="h-24 w-24 rounded-lg object-cover"/>:'เปิดภาพ '+(index+1)}</span>
}

function Actions({r,last,state,approve,trial,call,done}:{r:Trial;last?:Order;state:string;approve:boolean;trial:boolean;call:(url:string,init:RequestInit)=>Promise<any>;done:()=>void}){
 const [unit,setUnit]=useState(last?.department||suggest(r.risk_type))
 const [saved,lock]=useState(false)
 const working=['working','in_progress'].includes(state)
 const next=['pending','pending_approval','closed'].includes(state)?-1:last?.routing_only?(approve?0:-1):working&&last?2:last&&['received','assigned','returned'].includes(state)?1:!last&&approve&&state==='received'?0:-1
 if(saved||next<0)return null
 const labels=['รับเรื่อง','ดำเนินการ','ส่งผลงาน']
 async function route(){
 if(saved||next!==0||!departments.includes(unit))return
 lock(true)
 try{
 await call('/api/staff/dispatch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'route',trial,id:r.id,revision:(last?.revision||0)+1,department:unit,partners:[],instruction:'ส่งต่อหน่วยงานเพื่อรับเรื่อง'})})
 done()
 }catch{lock(false);void Swal.fire('ส่งต่อไม่ได้ กรุณารีเฟรชรายการ')}
 }
 async function open(n:number){
 if(saved||n!==next)return
 const preset=['เจ้าหน้าที่รับเรื่องแล้ว และกำลังตรวจสอบเพื่อดำเนินการ','เจ้าหน้าที่กำลังดำเนินการตามคำร้องของท่าน','ดำเนินการเรียบร้อยแล้ว ขอบคุณที่แจ้งข้อมูล'][n]
 let changed=false
 const result=await Swal.fire({
 titleText:(trial?'ทดสอบ · ':'')+labels[n]+' · '+r.village_name,
 showDenyButton:trial&&n===0&&unit!==last?.department,denyButtonText:'ส่งต่ออย่างเดียว',denyButtonColor:'#475569',
 showCloseButton:true,showLoaderOnConfirm:true,allowOutsideClick:()=>!Swal.isLoading(),allowEscapeKey:()=>!Swal.isLoading(),
 confirmButtonColor:'#0f766e',confirmButtonText:n===2?'บันทึกและส่งผลงานเพื่ออนุมัติ':'บันทึกและอัปเดตสถานะ',
 html:`<div style="text-align:left;font-size:16px;color:#173449">
 ${n===0&&trial?'<details><summary>หน่วยงานร่วม</summary>'+departments.filter(x=>x!==unit).map(x=>'<label style="display:block;padding:8px"><input type="checkbox" name="partner" value="'+x+'" '+(last?.partners.includes(x)?'checked':'')+'> '+x+'</label>').join('')+'</details>':''}
 <label>รายละเอียดภายใน (ไม่บังคับ)<textarea id="inside" maxlength="500" rows="3" style="width:100%;padding:12px;border:1px solid #ccd6db;border-radius:12px;margin:6px 0 14px"></textarea></label>
 <label>ข้อความที่ผู้แจ้งเห็นผ่าน QR ${n===2?'หลังอนุมัติ':''}<textarea id="outside" maxlength="600" rows="3" style="width:100%;padding:12px;border:1px solid #ccd6db;border-radius:12px;margin:6px 0 14px">${preset}</textarea></label>
 <label>ภาพประกอบ (ไม่เกิน 2 รูป รูปละ 5 MB)<input id="pics" multiple type="file" accept="image/jpeg,image/png,image/webp" style="width:100%;border:1px dashed #94a3b8;padding:12px;margin:8px 0 14px;border-radius:12px"></label>
 <label><input id="share" type="checkbox"> ตรวจภาพแล้ว อนุญาตให้ผู้แจ้งดูผ่าน QR</label></div>`,
 preConfirm:async()=>{
 try{
 const root=Swal.getPopup()!
 const note=root.querySelector<HTMLTextAreaElement>('#inside')!.value.trim()
 const pub=root.querySelector<HTMLTextAreaElement>('#outside')!.value.trim()||preset
 const share=root.querySelector<HTMLInputElement>('#share')!.checked
 const files=Array.from(root.querySelector<HTMLInputElement>('#pics')!.files||[])
 if(files.length>2||files.some(x=>x.size>5242880||!['image/jpeg','image/png','image/webp'].includes(x.type)))throw Error()
 const photos:File[]=[]
 for(const file of files){const pic=await compressImage(file);if(pic.size>1200000)throw Error();photos.push(pic)}
 const revision=last?.revision||0
 const send=(body:object,path='/api/staff/dispatch')=>call(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,trial,...body})})
 if(n===0){
 await send({action:'assign',revision:revision+1,department:unit,partners:!trial?(last?.partners||[]):Array.from(root.querySelectorAll<HTMLInputElement>('input[name=partner]:checked')).map(x=>x.value),instruction:note||'ตรวจสอบและดำเนินการตามภารกิจ'})
 changed=true
 }else if(n===2||!working){
 if(trial)await send({action:'stage',revision:revision+1,stage:n===2?'pending':'working',note:note||labels[n]})
 else if(n===1)await send({revision,withNote:true},'/api/staff/reports/start')
 else{
 const body=new FormData();body.set('details',note||'ดำเนินการแล้ว ขอส่งผลงานเพื่ออนุมัติ')
 photos.forEach((pic,i)=>body.set('image'+(i+1),pic))
 await call('/api/staff/reports/'+r.id+'/action',{method:'POST',body})
 }
 changed=true
 }
 const b=new FormData();b.set('id',r.id);b.set('trial',String(trial));b.set('step',['มอบหมายงาน','ระหว่างดำเนินการ','ผลรอตรวจรับ'][n]);b.set('private',n===1?note:'');b.set('public',pub)
 if(share)b.set('publish','yes')
 if(n!==2||trial||share)photos.forEach(p=>b.append('photo',p))
 await call('/api/staff/progress',{method:'POST',body:b})
 return 'ok'
 }catch{if(changed)return 'partial';Swal.showValidationMessage('บันทึกไม่ได้ ตรวจสอบสถานะงานและขนาดภาพอีกครั้ง');return false}
 }})
 if(result.isDenied){const ok=await Swal.fire({titleText:'ส่งต่อให้ '+unit+' โดยยังไม่รับเรื่อง?',text:'จะไม่บันทึกข้อความและภาพในแบบรับเรื่อง',showCancelButton:true,cancelButtonText:'ยกเลิก',confirmButtonText:'ยืนยันส่งต่อ'});if(ok.isConfirmed)await route();return}
 if(changed||result.isConfirmed){lock(true);done();if(result.value==='partial'||!result.isConfirmed)void Swal.fire('สถานะเปลี่ยนแล้ว กรุณาตรวจสอบข้อความและภาพที่อาจบันทึกไม่ครบ')}
 }
 return <div className="queue-actions">
 {next===0&&trial&&<select aria-label="หน่วยงานหลัก" className="w-full rounded-xl bg-white p-3 text-black sm:w-auto" value={unit} onChange={e=>setUnit(e.target.value)}><option value="รอจำแนก">เลือกหน่วยงาน</option>{departments.map(x=><option key={x}>{x}</option>)}</select>}

 {labels.map((x,n)=>n!==next?null:<button key={x} disabled={n!==next||(n===0&&!departments.includes(unit))} onClick={()=>void open(n)} className={'min-h-12 flex-1 rounded-xl px-2 font-bold disabled:opacity-70 disabled:cursor-not-allowed '+['bg-blue-100 text-blue-900','bg-amber-100 text-amber-900','bg-emerald-100 text-emerald-900'][n]}>{x}</button>)}
 </div>
}

