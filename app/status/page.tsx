'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import {History,elapsed,type EventRow} from './History'
type PublicReportStatus=BaseReport & {phase?:string;events?:EventRow[]|null}
import type { PublicReportStatus as BaseReport } from '@/lib/report-status/security';

type StatusResponse = { ok: true; report: PublicReportStatus } | {
  ok: false;
  code?: string;
  error: string;
  retryAfterSeconds?: number;
  receivedLength?: number;
};

const formatDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'medium', timeZone:'Asia/Bangkok' }).format(new Date(value))
  : 'ยังไม่มีข้อมูลเวลา';

export default function StatusPage() {
  const [token, setToken] = useState('');
  const [report, setReport] = useState<PublicReportStatus | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [updated,stamp]=useState('')
  const generation=React.useRef(0)
  const fetchStatus = useCallback(async (value: string,quiet=false) => {
    const normalized = value.trim();
    if (!normalized) return;
    setIsSearching(true);
    setErrorMessage('');
    const seq=++generation.current
    if(!quiet)setReport(null);

    try {
      const response = await fetch('/api/report-status', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: normalized }),
      });
      const payload = await response.json() as StatusResponse;
      if (!response.ok || !payload.ok) {
        if (!payload.ok && payload.code === 'RATE_LIMITED' && payload.retryAfterSeconds) {
          throw new Error(`${payload.error} (ประมาณ ${Math.ceil(payload.retryAfterSeconds / 60)} นาที)`);
        }
        if (!payload.ok && payload.code === 'INVALID_TOKEN_FORMAT' && typeof payload.receivedLength === 'number') {
          throw new Error(`${payload.error} ระบบได้รับ ${payload.receivedLength} ตัวอักษร`);
        }
        throw new Error(payload.ok ? 'ไม่สามารถค้นหาคำร้องได้' : payload.error);
      }
      if(seq===generation.current){setReport(payload.report);stamp(new Date().toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok'}))}
    } catch (error) {
      if(seq===generation.current)setErrorMessage(error instanceof Error ? error.message : 'ระบบติดตามขัดข้องชั่วคราว กรุณาลองใหม่');
    } finally {
      if(seq===generation.current)setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    const parameters = new URLSearchParams(window.location.search);
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const tokenFromUrl = fragment.get('token') || parameters.get('token') || parameters.get('code');
    const tokenFromStorage = localStorage.getItem('bl_latest_tracking_code');
    const initialToken = tokenFromUrl || tokenFromStorage;
    if (initialToken) {
      if (tokenFromUrl) window.history.replaceState({}, '', window.location.pathname);
      setToken(initialToken);
      void fetchStatus(initialToken);
    }
  }, [fetchStatus]);

  const phase=report?.phase
  const step=phase==='closed'?3:['working','in_progress','pending','pending_approval','returned'].includes(phase||'')?2:phase==='assigned'?1:0
  const headline=phase==='unknown'?'ตรวจสอบสถานะรับเรื่องไม่ได้':phase==='pending'||phase==='pending_approval'?'รอตรวจรับ':['ส่งคำร้องแล้ว','รับเรื่องแล้ว','กำลังดำเนินการ','เสร็จสิ้น'][step]
  useEffect(()=>{
    if(!report||step===3||isSearching||errorMessage)return
    const timer=setInterval(()=>{if(!document.hidden)void fetchStatus(token,true)},30000)
    return ()=>clearInterval(timer)
  },[report,step,isSearching,errorMessage,token,fetchStatus])
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void fetchStatus(token);
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:py-12">
      <div className="mx-auto w-full max-w-2xl">
        {!report&&<header className="mb-7 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#176b68] text-2xl text-white shadow-lg shadow-teal-200" aria-hidden="true"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></div>
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">ติดตามสถานะคำร้อง</h1>
          <p className="mt-2 text-base text-slate-600">เทศบาลตำบลบ่อหลวง จังหวัดเชียงใหม่</p>
        </header>}

        {!report&&<section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="lookup-title">
          <div className="mb-5 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-base leading-relaxed text-blue-900">
            <p className="font-bold">ใช้รหัสจากสลิปหรือเปิดผ่าน QR Code</p>
            <p className="mt-1 text-[16px] text-blue-700">รหัสเป็นกุญแจดูข้อมูลคำร้อง กรุณาเก็บเป็นความลับและไม่เผยแพร่ในที่สาธารณะ</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label id="lookup-title" htmlFor="tracking-token" className="mb-2 block text-base font-extrabold text-slate-800">รหัสติดตามคำร้อง</label>
              <input
                id="tracking-token"
                type="text"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="BL_xxxxxxxxxxxxxxxxxxxxxxxx"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby="token-help"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3.5 font-mono text-base outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
              />
              <p id="token-help" className="mt-2 text-[16px] text-slate-600">รหัส 6 หลักแบบเดิมถูกยกเลิกเพื่อป้องกันการคาดเดาคำร้อง หากมีรหัสเดิมให้ติดต่อเทศบาล</p>
            </div>
            <button
              type="submit"
              disabled={isSearching || !token.trim()}
              className="flex w-full items-center justify-center rounded-xl bg-[#176b68] px-4 py-3.5 font-bold text-white shadow-md shadow-teal-100 transition hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-blue-200 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
            >
              {isSearching ? 'กำลังตรวจสอบอย่างปลอดภัย…' : 'ตรวจสอบสถานะ'}
            </button>
          </form>

          {errorMessage && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-center text-base font-bold text-rose-700" role="alert">
              {errorMessage}
            </div>
          )}
        </section>}

        {report && (
          <article className="mt-1 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4 sm:px-7">
              <div>
                <p className="text-[16px] font-bold uppercase tracking-wider text-slate-600">เลขอ้างอิงแบบปกปิด</p>
                <p className="mt-1 font-mono text-base font-bold text-slate-800">{report.reference}</p>
              </div>
              <span className={`rounded-full border px-4 py-2 text-base font-extrabold ${step===3?'border-teal-200 bg-teal-50 text-teal-800':step===2?'border-amber-200 bg-amber-50 text-amber-900':step===1?'border-blue-200 bg-blue-50 text-blue-800':'border-slate-200 bg-slate-50 text-slate-700'}`}>{headline}</span>
            </div>

            <div className="space-y-4 p-4 sm:p-6">
              <h1 className="text-xl font-bold">{report.riskType} · {report.villageName}</h1>
              <ol aria-label="ความคืบหน้า 4 ขั้นตอน" className="grid grid-cols-4 gap-1 text-center text-sm font-semibold">{['ส่งคำร้อง','รับเรื่อง','ดำเนินการ','เสร็จสิ้น'].map((label,n)=><li key={label} aria-current={step===n?'step':undefined} className={n<=step?'text-teal-800':'text-slate-500'}><div className={'mb-2 h-1.5 rounded-full '+(n<=step?'bg-teal-700':'bg-slate-200')}/>{label}</li>)}</ol>
              <div className="rounded-xl bg-teal-50 p-4 text-base text-teal-950">{phase==='unknown'?headline:step===0?'ส่งคำร้องเรียบร้อยแล้ว รอเจ้าหน้าที่รับเรื่อง':report.publicUpdate}</div>
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-slate-600">อัปเดต {updated}{step!==3&&!errorMessage?' · อัปเดตอัตโนมัติทุก 30 วินาที':''}</span><button disabled={isSearching} className="rounded-xl border px-4 py-3 font-bold text-teal-800" onClick={()=>void fetchStatus(token,true)}>{isSearching?'กำลังโหลด…':'อัปเดต'}</button></div>
              {errorMessage&&<p role="alert" className="text-red-700">{errorMessage}</p>}
              <button className="py-2 font-bold text-blue-800" onClick={()=>{generation.current++;setIsSearching(false);setToken('');setReport(null);setErrorMessage('')}}>ค้นหาคำร้องอื่น</button>
              <details><summary className="cursor-pointer py-3 font-bold">รายละเอียดคำร้อง</summary>
              <section className="grid gap-3 sm:grid-cols-2" aria-label="ข้อมูลสาธารณะของคำร้อง">
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4"><p className="text-[16px] font-bold text-slate-600">ประเภทภัย</p><p className="mt-1 font-extrabold text-slate-900">{report.riskType}</p></div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4"><p className="text-[16px] font-bold text-slate-600">พื้นที่ระดับหมู่บ้าน</p><p className="mt-1 font-extrabold text-slate-900">{report.villageName}</p></div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4"><p className="text-[16px] font-bold text-slate-600">ระดับความเร่งด่วน</p><p className="mt-1 font-extrabold text-slate-900">{report.severityLevel ? `ระดับ ${report.severityLevel}` : 'ไม่เปิดเผย'}</p></div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4"><p className="text-[16px] font-bold text-slate-600">ส่งคำร้องเมื่อ</p><p className="mt-1 font-semibold text-slate-800">{formatDate(report.createdAt)}</p></div>
              </section>

              </details>

              <section className="rounded-2xl border border-slate-200 p-4 text-base leading-relaxed">
                <h2 className="text-xl font-bold">ความคืบหน้าการดำเนินงาน</h2>
                {report.resolvedAt&&<p className="mt-2 font-semibold text-teal-800">{elapsed(report.createdAt,report.resolvedAt)}</p>}
                {report.events==null?<p>โหลดประวัติไม่ได้ กรุณาตรวจสอบสถานะอีกครั้ง</p>:<History items={[
                  ...(report.createdAt?[{title:'ส่งคำร้อง',time:report.createdAt,photo:report.beforeImageUrl||undefined}]:[]),
                  ...report.events,
                  ...(report.resolvedAt&&!report.events.some(x=>['อนุมัติปิดงาน','ดำเนินการเสร็จแล้ว'].includes(x.title))?[{title:'ปิดงานแล้ว',time:report.resolvedAt}]:[])
                ]}/>}
                <p className="text-slate-600">ภาพเปิดได้ 5 นาที หากหมดเวลาให้กดตรวจสอบสถานะอีกครั้ง</p>
              </section>
              {(() => {
                const before=report.beforeImageUrl||report.events?.find(x=>x.title==='ภาพรับแจ้ง'&&x.photo)?.photo
                const after=report.afterImageUrl||report.events?.slice().reverse().find(x=>['ตรวจรับและปิดงาน','รายงานผล'].includes(x.title)&&x.photo)?.photo
                return after&& (
                <details><summary className="cursor-pointer py-2 font-semibold text-teal-800">ดูภาพเปรียบเทียบและผลการดำเนินงาน</summary><section aria-labelledby="evidence-title">
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                    <h2 id="evidence-title" className="text-base font-extrabold text-slate-800">{before?'ภาพก่อนและหลังดำเนินการ':'ภาพผลการดำเนินงาน'}</h2>
                    <p className="text-base text-slate-600">ลิงก์ภาพมีอายุชั่วคราว 5 นาที</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {before && <figure><img src={before} alt="ภาพเหตุการณ์ก่อนดำเนินการ" className="aspect-video w-full rounded-2xl border border-slate-200 object-contain" /><figcaption className="mt-2 text-[16px] font-bold text-slate-600">ก่อนดำเนินการ</figcaption></figure>}
                    {after && <figure><img src={after} alt="ภาพผลหลังดำเนินการ" className="aspect-video w-full rounded-2xl border border-emerald-200 object-contain" /><figcaption className="mt-2 text-[16px] font-bold text-emerald-700">หลังดำเนินการ</figcaption></figure>}
                  </div>
                </section></details>
              )})()}

              <div className="rounded-2xl border border-slate-200 p-4 text-[16px] leading-relaxed text-slate-600">
                เพื่อคุ้มครองผู้แจ้ง หน้านี้ไม่แสดงชื่อผู้แจ้ง เบอร์ติดต่อ ที่อยู่ พิกัดละเอียด หรือข้อความเหตุการณ์ฉบับเต็ม
              </div>
            </div>
          </article>
        )}

        <nav className="mt-6 flex flex-wrap justify-center gap-3 text-base font-bold" aria-label="ลิงก์ที่เกี่ยวข้อง">
          <Link href="/report" prefetch={false} className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-blue-700 hover:bg-blue-50">แจ้งเหตุใหม่</Link>
          <Link href="/" prefetch={false} className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-slate-700 hover:bg-slate-100">กลับหน้าหลัก GIS</Link>
        </nav>
      </div>
    </main>
  );
}
