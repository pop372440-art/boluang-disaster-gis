'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import './dashboard.css';
import {
  countBy,
  filterIncidents,
  isResolvedStatus,
  type DashboardFilters,
  type PublicIncident,
} from '@/lib/dashboard/public-dashboard';

type DashboardMetadata = {
  generatedAt: string;
  newestIncidentAt: string | null;
  source: string;
  dataType: string;
  refreshSeconds: number;
  rowLimit: number;
  truncated: boolean;
};

type DashboardResponse = {
  ok: boolean;
  error?: string;
  metadata?: DashboardMetadata;
  incidents?: PublicIncident[];
};

const EMPTY_FILTERS: DashboardFilters = {
  dateFrom: '',
  dateTo: '',
  village: '',
  riskType: '',
  status: '',
};

const colors=['#087e78','#4164ac','#d8872c','#8d63b7','#c45665','#658699'];
const paths={
 map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6-14v16',
 refresh:'M20 10a8 8 0 1 0-1 7 M20 4v6h-6',
 reports:'M5 3h14v18H5z M9 8h6m-6 4h6m-6 4h3',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
 check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12l3 3 5-6',
 rate:'M3 20h18M6 16v-4m6 4V8m6 8V4'
}
function Icon({name}:{name:keyof typeof paths}){
 return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}
function thaiDay(offset:number){
 return new Date(Date.now()+7*3600000-offset*86400000).toISOString().slice(0,10)
}
const dateTimeFormatter = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
});

function formatDateTime(value: string | null) {
  if (!value) return 'ยังไม่มีข้อมูล';
  return `${dateTimeFormatter.format(new Date(value))} น.`;
}

function uniqueSorted(values: string[]) {
  return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b, 'th'));
}

export default function PublicDashboard() {
  const [page,setPage]=useState(0);
  const [incidents, setIncidents] = useState<PublicIncident[]>([]);
  const [metadata, setMetadata] = useState<DashboardMetadata | null>(null);
  const [filters, setFilters] = useState<DashboardFilters>(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (manual = false, signal?: AbortSignal) => {
    if (manual) setRefreshing(true);
    try {
      const suffix = manual ? `?refresh=${Date.now()}` : '';
      const response = await fetch(`/api/dashboard${suffix}`, { signal, cache: 'no-store' });
      const result = await response.json() as DashboardResponse;
      if (!response.ok || !result.ok || !result.metadata || !result.incidents) {
        throw new Error(result.error || 'ไม่สามารถโหลดข้อมูลสรุปได้');
      }
      setIncidents(result.incidents);
      setMetadata(result.metadata);
      setError('');
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === 'AbortError') return;
      setError(loadError instanceof Error ? loadError.message : 'ไม่สามารถโหลดข้อมูลสรุปได้');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadDashboard(false, controller.signal);
    const interval = window.setInterval(() => void loadDashboard(), 60_000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [loadDashboard]);

  const filtered = useMemo(() => filterIncidents(incidents, filters), [incidents, filters]);
  const resolved = useMemo(() => filtered.filter(item => isResolvedStatus(item.status)).length, [filtered]);
  const riskData = useMemo(() => countBy(filtered, 'riskType'), [filtered]);
  const villageData = useMemo(() => countBy(filtered, 'villageName').slice(0, 5), [filtered]);
  const villages = useMemo(() => uniqueSorted(incidents.map(item => item.villageName)), [incidents]);
  const riskTypes = useMemo(() => uniqueSorted(incidents.map(item => item.riskType)), [incidents]);
  const statuses = useMemo(() => uniqueSorted(incidents.map(item => item.status)), [incidents]);
  const hasFilters = Object.values(filters).some(Boolean);

  const updateFilter = (field: keyof DashboardFilters, value: string) => {
    setPage(0);
    setFilters(current => ({ ...current, [field]: value }));
  };

  if (loading) {
    return (
      <main className="flex bl-ui min-h-screen flex-col items-center justify-center bg-white text-slate-900" aria-busy="true">
        <div className="mb-4 h-12 w-12 animate-spin rounded-full border-4 border-sky-200 border-t-transparent" aria-hidden="true" />
        <p className="font-semibold text-sky-700" role="status">กำลังโหลดข้อมูลสรุปสถานการณ์…</p>
      </main>
    );
  }

  const total=filtered.length
  const pct=total?resolved*100/total:0
  const current=Math.min(page,Math.max(0,Math.ceil(total/10)-1))
  const invalid=filters.dateFrom&&filters.dateTo&&filters.dateFrom>filters.dateTo
  const reset=()=>{setFilters(EMPTY_FILTERS);setPage(0)}
  const options=[['village','หมู่บ้าน',villages],['riskType','ประเภทเหตุ',riskTypes],['status','สถานะ',statuses]] as const
  const metrics=[
    ['reports','แจ้งเหตุทั้งหมด',total,'รายการ'],
    ['clock','งานคงค้าง',total-resolved,'รายการ'],
    ['check','เสร็จสิ้น',resolved,'รายการ'],
    ['rate','อัตราปิดงาน',total?Number(pct.toFixed(1)):'—','%']
  ] as const
  const stops=riskData.map(({value},i)=>{
    const start=riskData.slice(0,i).reduce((n,r)=>n+r.value,0)
    return colors[i%colors.length]+' '+start*100/total+'% '+(start+value)*100/total+'%'
  })
  return <div className="bo-stats">
    <nav><div className="wrap line">
      <div className="brand"><Icon name="rate"/><div><h1>สถิติการแจ้งเหตุ</h1><p>เทศบาลตำบลบ่อหลวง จ.เชียงใหม่</p></div></div>
      <Link href="/" aria-label="กลับแผนที่" title="กลับแผนที่"><Icon name="map"/><span>กลับแผนที่</span></Link>
    </div></nav>
    <main className="wrap">
      <div className="line heading"><p>รายงานจากประชาชน · อัปเดตทุก 1 นาที</p>
      <div className="stamp">{metadata&&<small>{error?'ข้อมูลเดิม':'อัปเดต'} {formatDateTime(metadata.generatedAt)}</small>}<button disabled={refreshing} onClick={()=>void loadDashboard(true)}><Icon name="refresh"/>{refreshing?'กำลังโหลด…':'รีเฟรช'}</button></div></div>
      {error&&<p role="alert">โหลดข้อมูลไม่สำเร็จ {metadata?'กำลังแสดงข้อมูลที่โหลดได้ครั้งล่าสุด':'กรุณากดรีเฟรชอีกครั้ง'}</p>}
      {metadata&&<>
      {metadata.truncated&&<p role="alert">สถิติครอบคลุมเฉพาะ {metadata.rowLimit.toLocaleString()} รายการล่าสุด</p>}
      <section className="quick" aria-label="ช่วงเวลา">
        <div className="range">{[0,1,7,30].map(days=><button key={days} aria-pressed={days?filters.dateFrom===thaiDay(days-1)&&filters.dateTo===thaiDay(0):!filters.dateFrom&&!filters.dateTo} onClick={()=>{setPage(0);setFilters({...filters,dateFrom:days?thaiDay(days-1):'',dateTo:days?thaiDay(0):''})}}>{days===0?'ทุกช่วงเวลา':days===1?'วันนี้':days+' วัน'}</button>)}</div>
      </section>
      {!invalid&&(<section className="metrics" aria-label="สถิติตามตัวกรอง" aria-live="polite">{metrics.map(([name,title,n,unit])=><article key={name} className={'box '+name}><h2><Icon name={name}/>{title}</h2><b>{n.toLocaleString()}</b> {unit}
      {name==='rate'&&<div className="track"><i style={{width:pct+'%'}}/></div>}</article>)}</section>)}
      <div className="filter-panel box">
        <details className="filters">
          <summary>ตัวกรองเพิ่มเติม</summary>
        <div className="fields">{(['dateFrom','dateTo'] as const).map(k=><label key={k}>{k==='dateFrom'?'ตั้งแต่วันที่':'ถึงวันที่'}<input type="date" value={filters[k]} onChange={e=>updateFilter(k,e.target.value)}/></label>)}
        {options.map(([k,label,values])=><label key={k}>{label}<select value={filters[k]} onChange={e=>updateFilter(k,e.target.value)}><option value="">ทั้งหมด</option>{values.map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
        </details>
        <button className="clear" disabled={!hasFilters} onClick={reset}>ล้างตัวกรอง</button>
        {hasFilters&&<p className="applied" aria-live="polite">{[filters.dateFrom&&'ตั้งแต่ '+filters.dateFrom,filters.dateTo&&'ถึง '+filters.dateTo,filters.village,filters.riskType,filters.status].filter(Boolean).join(' · ')}</p>}
      </div>
      {invalid?<p role="alert">วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด</p>:<>
      {!total?<section className="box blank"><h2>{hasFilters?'ไม่พบรายการตามตัวกรอง':'ยังไม่มีรายงาน'}</h2>{hasFilters&&<button onClick={reset}>แสดงทั้งหมด</button>}</section>:<>
      <section className="graphs">
        <article className="box"><div className="line"><h2>สัดส่วนประเภทเหตุ</h2><small>{riskData.length} ประเภท</small></div>
        <p>แตะประเภทเหตุเพื่อกรองรายการ</p><div className="split"><div className="ring" aria-hidden="true" style={{background:'conic-gradient('+stops.join(',')+')'}}><div><b>{total.toLocaleString()}</b>รายการ</div></div>
        <div className="legend">{riskData.map(({name,value},i)=><button key={name} aria-pressed={filters.riskType===name} onClick={()=>updateFilter('riskType',filters.riskType?'':name)}><i style={{background:colors[i%colors.length]}}/>{name}<strong>{value}</strong><small>{Number((100*value/total).toFixed(1))}%</small></button>)}</div></div></article>
        <article className="box"><div className="line"><h2>พื้นที่รับแจ้งสูงสุด</h2><small>5 อันดับแรก · รายการ</small></div>
        <p>แตะชื่อหมู่บ้านเพื่อกรองรายการ</p>{villageData.map(({name,value},i)=><button className="rank" key={name} aria-pressed={filters.village===name} onClick={()=>updateFilter('village',filters.village?'':name)}><small>{i+1}</small><span>{name}</span><span className="track"><i style={{width:value/villageData[0].value*100+'%'}}/></span><strong>{value}</strong></button>)}</article>
      </section>
      <p className="hint">จำนวนรับแจ้งไม่ได้บ่งชี้ระดับความเสี่ยง</p>
      <section className="box records"><div className="line"><h2>รายการแจ้งเหตุ</h2><small>ใหม่ไปเก่า · {current*10+1}–{Math.min(total,current*10+10)} จาก {total}</small></div>
      <table><thead><tr>{['วันและเวลา','ประเภทเหตุ','หมู่บ้าน','ระดับความรุนแรง','สถานะ'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
      {filtered.slice(current*10,current*10+10).map((r,i)=><tr key={i}><td>{formatDateTime(r.createdAt)}</td><td><strong>{r.riskType}</strong></td><td>{r.villageName}</td><td><span>ระดับความรุนแรง </span>{r.severityLevel??'ไม่ระบุ'}</td><td><em className={isResolvedStatus(r.status)?'closed':''}>{isResolvedStatus(r.status)?'เสร็จสิ้น':r.status}</em></td></tr>)}</tbody></table>
      {total>10&&<div className="line"><button disabled={!current} onClick={()=>setPage(current-1)}>ก่อนหน้า</button> หน้า {current+1} / {Math.ceil(total/10)} <button disabled={(current+1)*10>=total} onClick={()=>setPage(current+1)}>ถัดไป</button></div>}</section>
      </>}</>}
      <details><summary>แหล่งข้อมูลและข้อจำกัด</summary>แบบฟอร์มประชาชนและสถานะที่เจ้าหน้าที่บันทึก · เวลาไทย · รับแจ้งล่าสุดในฐานข้อมูล {formatDateTime(metadata.newestIncidentAt)}<br/>ข้อมูลนี้ใช้สรุปสถิติ ไม่ใช้สั่งการสด ระบบอาจช่วยร่างข้อความด้วย AI แต่ไม่ได้บันทึกการใช้ AI แยกรายการ</details>
      </>}
    </main>
  </div>
}

