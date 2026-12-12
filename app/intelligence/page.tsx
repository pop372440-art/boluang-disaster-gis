'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import 'leaflet/dist/leaflet.css';
import { inferSeasonalMode, SEASONAL_MODES, type IntelligenceLayerId, type SeasonalMode } from '@/lib/environment/seasonal-mode';
import { getScreeningStatus } from '@/lib/environment/screening-status';
import { assessIntelligenceQuality } from '@/lib/environment/intelligence-quality';
import { landslideFeatureStyle } from '@/lib/radar/landslide-style';
import CenterNav from '@/components/center/CenterNav';

const MapContainer = dynamic(() => import('react-leaflet').then((module) => module.MapContainer), { ssr: false });
const TileLayer = dynamic(() => import('react-leaflet').then((module) => module.TileLayer), { ssr: false });
const GeoJSON = dynamic(() => import('react-leaflet').then((module) => module.GeoJSON), { ssr: false });
const CircleMarker = dynamic(() => import('react-leaflet').then((module) => module.CircleMarker), { ssr: false });
const Popup = dynamic(() => import('react-leaflet').then((module) => module.Popup), { ssr: false });
const MapFocus = dynamic(() => import('@/components/intelligence/map-focus'), { ssr: false });

const MODES = Object.keys(SEASONAL_MODES) as SeasonalMode[];
const VILLAGES = ['บ้านบ่อหลวง','บ้านวังกอง','บ้านขุน','บ้านนาฟ่อน','บ้านแม่ลายเหนือ','บ้านแม่ลายใต้','บ้านพุย','บ้านกิ่วลม','บ้านแม่สะนาม','บ้านเตียนอาง','บ้านบ่อสะแง๋','บ้านบ่อพะแวน','บ้านแม่หืด'];
const VILLAGE_IDS = new Map(VILLAGES.map((name, index) => [name, `moo-${index + 1}`]));
type ToggleLayerId = Exclude<IntelligenceLayerId, 'unavailable'> | 'villages';
type VillageSnapshot = { village_id: string; observed_at: string; rain_1h_mm: number | null; rain_3h_mm: number | null; rain_24h_mm: number | null; api_7d_mm: number | null; risk_index: number | null; risk_level: string; confidence: string; sample_count: number; sample_coverage: number };
type RadarFrame = { host: string; path: string; time: number };

const RISK_COLORS: Record<string, string> = { normal: '#22c55e', watch: '#facc15', warning: '#f97316', danger: '#ef4444', critical: '#a855f7', unknown: '#64748b' };
const FALLBACK_VILLAGE_COLOR = '#22d3ee';

const fmt = (value: unknown, digits = 0) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—';
const aqLabel = (pm25: number | null) => pm25 == null ? 'รอข้อมูล' : pm25 <= 15 ? 'ดีมาก' : pm25 <= 25 ? 'ดี' : pm25 <= 37.5 ? 'ปานกลาง' : pm25 <= 75 ? 'เริ่มมีผลกระทบ' : 'มีผลกระทบ';
const timeLabel = (value: string | null | undefined) => value ? new Intl.DateTimeFormat('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(new Date(value)) : 'ไม่ทราบเวลา';
const hourLabel = (value: string) => new Intl.DateTimeFormat('th-TH', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }).format(new Date(value));
const dayLabel = (value: string) => new Intl.DateTimeFormat('th-TH', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' }).format(new Date(value));
const windCompass = (degree: number | null | undefined) => {
  if (typeof degree !== 'number') return 'ไม่ทราบทิศ';
  return ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'][Math.round(degree / 45) % 8];
};

export default function IntelligencePage() {
  const [mode, setMode] = useState<SeasonalMode>(() => inferSeasonalMode(new Date().getMonth() + 1));
  const [payload, setPayload] = useState<any>(null);
  const [nwp, setNwp] = useState<any>(null);
  const [boundary, setBoundary] = useState<any>(null);
  const [villageBoundaries, setVillageBoundaries] = useState<any>(null);
  const [visibleLayers, setVisibleLayers] = useState<Record<ToggleLayerId, boolean>>({ villages: true, radar: false, villageRain: true, wind: false, landslide: false, temperature: false, humidity: false, visibility: false, air: false, hotspots: true, uv: false });
  const [landslide, setLandslide] = useState<any>(null);
  const [radarFrame, setRadarFrame] = useState<RadarFrame | null>(null);
  const [villageSnapshots, setVillageSnapshots] = useState<VillageSnapshot[]>([]);
  const [optionalSourceState, setOptionalSourceState] = useState({ radar: 'loading', villages: 'loading' } as Record<'radar' | 'villages', 'loading' | 'ready' | 'unavailable'>);
  const [selectedVillage, setSelectedVillage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch('/api/environment/summary', { signal: controller.signal }).then(async (response) => {
        if (!response.ok && response.status !== 207) throw new Error(`Environment API HTTP ${response.status}`);
        return response.json();
      }),
      fetch('/geojson/boluang.json', { signal: controller.signal }).then((response) => response.json()),
      fetch('/geojson/block.json', { signal: controller.signal }).then((response) => response.json()),
      fetch('/api/weather/nwp', { signal: controller.signal }).then(async (response) => response.ok ? response.json() : null),
    ]).then(([summary, tambonGeojson, villageGeojson, nwpComparison]) => {
      setPayload(summary); setBoundary(tambonGeojson); setVillageBoundaries(villageGeojson); setNwp(nwpComparison); setError(null);
    }).catch((reason) => {
      if (reason?.name !== 'AbortError') setError('โหลดข้อมูลสิ่งแวดล้อมไม่สำเร็จ กรุณาลองใหม่');
    }).finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([
      fetch('/geojson/boluang_landslide_risk.json', { signal: controller.signal }).then(async (response) => {
        if (!response.ok) throw new Error('landslide unavailable');
        return response.json();
      }),
      fetch('/api/radar/frames', { signal: controller.signal, cache: 'no-store' }).then(async (response) => {
        if (!response.ok) throw new Error('radar unavailable');
        const data = await response.json();
        const frames = Array.isArray(data.observedFrames) ? data.observedFrames : [];
        const latest = frames[frames.length - 1];
        if (!latest?.path || !data.host) throw new Error('radar frame unavailable');
        return { host: data.host, path: latest.path, time: latest.time } as RadarFrame;
      }),
      fetch('/api/radar/snapshots/latest', { signal: controller.signal, cache: 'no-store' }).then(async (response) => {
        if (!response.ok) throw new Error('village snapshots unavailable');
        const data = await response.json();
        return Array.isArray(data.snapshots) ? data.snapshots as VillageSnapshot[] : [];
      }),
    ]).then(([landslideResult, radarResult, snapshotResult]) => {
      if (controller.signal.aborted) return;
      if (landslideResult.status === 'fulfilled') setLandslide(landslideResult.value);
      if (radarResult.status === 'fulfilled') setRadarFrame(radarResult.value);
      if (snapshotResult.status === 'fulfilled') setVillageSnapshots(snapshotResult.value);
      setOptionalSourceState({
        radar: radarResult.status === 'fulfilled' ? 'ready' : 'unavailable',
        villages: snapshotResult.status === 'fulfilled' && snapshotResult.value.length ? 'ready' : 'unavailable',
      });
    });
    return () => controller.abort();
  }, []);

  const current = payload?.weather?.current;
  const air = payload?.airQuality?.current;
  const daily = payload?.weather?.daily;
  const config = SEASONAL_MODES[mode];
  const sourceRows = useMemo(() => Object.values(payload?.sources ?? {}) as any[], [payload]);
  const hotspots = useMemo(() => Array.isArray(payload?.fire?.hotspots) ? payload.fire.hotspots : [], [payload]);
  const selectedVillageFeature = useMemo(() => villageBoundaries?.features?.find((feature: any) => feature?.properties?.own_villag === selectedVillage) ?? null, [selectedVillage, villageBoundaries]);
  const villageColors = useMemo(() => new Map<string, string>(
    (villageBoundaries?.features ?? []).map((feature: any) => [
      feature?.properties?.own_villag,
      feature?.properties?.fill ?? FALLBACK_VILLAGE_COLOR,
    ]),
  ), [villageBoundaries]);
  const snapshotsByVillage = useMemo(() => new Map(villageSnapshots.map((snapshot) => [snapshot.village_id, snapshot])), [villageSnapshots]);
  const selectedVillageSnapshot = selectedVillage ? snapshotsByVillage.get(VILLAGE_IDS.get(selectedVillage) ?? '') ?? null : null;
  const hourlyForecast = useMemo(() => {
    const hourly = payload?.weather?.hourly;
    if (!Array.isArray(hourly?.time)) return [];
    const now = Date.now();
    return hourly.time.map((time: string, index: number) => ({
      time,
      temperature: hourly.temperature_2m?.[index],
      rainProbability: hourly.precipitation_probability?.[index],
      rain: hourly.precipitation?.[index],
      wind: hourly.wind_speed_10m?.[index],
      gust: hourly.wind_gusts_10m?.[index],
      visibility: hourly.visibility?.[index],
    })).filter((item: any) => new Date(item.time).getTime() >= now - 30 * 60 * 1000).slice(0, 24);
  }, [payload]);
  const threeDayForecast = useMemo(() => Array.isArray(daily?.time) ? daily.time.slice(0, 3).map((time: string, index: number) => ({
    time,
    max: daily.temperature_2m_max?.[index],
    min: daily.temperature_2m_min?.[index],
    rain: daily.precipitation_sum?.[index],
    rainProbability: daily.precipitation_probability_max?.[index],
  })) : [], [daily]);
  const screening = useMemo(() => getScreeningStatus({
    precipitationMm: current?.precipitation,
    windGustKmh: current?.wind_gusts_10m,
    pm25: air?.pm2_5,
    hotspotCount: payload?.fire?.count,
  }), [air?.pm2_5, current?.precipitation, current?.wind_gusts_10m, payload?.fire?.count]);
  const isStale = payload?.fetchedAt ? Date.now() - new Date(payload.fetchedAt).getTime() > 20 * 60 * 1000 : true;
  const quality = useMemo(() => assessIntelligenceQuality({
    weatherReady: payload?.sources?.weather?.state === 'ready',
    airReady: payload?.sources?.airQuality?.state === 'ready',
    fireReady: payload?.sources?.fire?.state === 'ready',
    nwpUsable: Boolean(nwp?.consensus?.usable),
    villageSnapshotsAvailable: villageSnapshots.length > 0,
    fetchedAt: payload?.fetchedAt ?? null,
  }), [nwp?.consensus?.usable, payload?.fetchedAt, payload?.sources?.airQuality?.state, payload?.sources?.fire?.state, payload?.sources?.weather?.state, villageSnapshots.length]);
  const layerAvailable = (id: IntelligenceLayerId) => {
    if (id === 'unavailable') return false;
    if (id === 'radar') return optionalSourceState.radar === 'ready' && radarFrame != null;
    if (id === 'villageRain') return optionalSourceState.villages === 'ready' && villageSnapshots.length > 0;
    if (id === 'landslide') return landslide != null;
    if (id === 'hotspots') return payload?.fire?.state === 'ready';
    if (id === 'air') return typeof air?.pm2_5 === 'number';
    if (id === 'wind') return typeof current?.wind_speed_10m === 'number';
    if (id === 'temperature') return typeof current?.temperature_2m === 'number';
    if (id === 'humidity') return typeof current?.relative_humidity_2m === 'number';
    if (id === 'visibility') return hourlyForecast.some((hour: any) => typeof hour.visibility === 'number');
    if (id === 'uv') return typeof daily?.uv_index_max?.[0] === 'number';
    return false;
  };
  const toggleLayer = (id: IntelligenceLayerId) => {
    if (id === 'unavailable' || !layerAvailable(id)) return;
    setVisibleLayers((value) => ({ ...value, [id]: !value[id] }));
  };
  const weatherCards = [
    { label: 'อุณหภูมิ', value: `${fmt(current?.temperature_2m, 1)}°`, meta: `รู้สึก ${fmt(current?.apparent_temperature, 1)}°C`, source: 'แบบจำลอง Open-Meteo', tone: 'text-orange-700' },
    { label: 'ฝนขณะนี้', value: `${fmt(current?.precipitation, 1)}`, unit: 'มม.', meta: `วันนี้ ${fmt(daily?.precipitation_sum?.[0], 1)} มม.`, source: 'แบบจำลอง Open-Meteo', tone: 'text-sky-700' },
    { label: 'ลม / ลมกระโชก', value: `${fmt(current?.wind_speed_10m)}`, unit: 'กม./ชม.', meta: `${windCompass(current?.wind_direction_10m)} · กระโชก ${fmt(current?.wind_gusts_10m)} กม./ชม.`, source: 'แบบจำลอง Open-Meteo', tone: 'text-cyan-700' },
    { label: 'PM2.5 ประเมิน', value: `${fmt(air?.pm2_5, 1)}`, unit: 'µg/m³', meta: aqLabel(air?.pm2_5 ?? null), source: 'แบบจำลอง CAMS ไม่ใช่สถานีตรวจวัด', tone: 'text-amber-700' },
  ];

  return (
    <main className="bl-ui min-h-screen bg-slate-50 text-slate-900">
      <CenterNav />
      <header className="relative top-0 z-[1200] border-b border-slate-200 bg-white shadow-sm md:sticky">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-3 md:flex-row md:items-center md:justify-between md:px-5 md:py-3 lg:px-6">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-teal-800">เทศบาลตำบลบ่อหลวง</p>
            <h1 className="text-lg font-bold text-slate-900 md:text-xl">ศูนย์เฝ้าระวังอากาศ สิ่งแวดล้อม และภัยพิบัติ</h1>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="hidden rounded-lg border border-cyan-200 bg-cyan-300/10 px-3 py-2 text-sm font-bold text-cyan-700 lg:inline">มุมมองประชาชน</span>
            <Link href="/admin" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 sm:text-base">เข้าสู่ระบบเจ้าหน้าที่</Link>
            <Link href="/radar" className="rounded-xl bg-teal-700 px-4 py-2.5 text-base font-semibold text-white hover:bg-teal-800">เปิดเรดาร์</Link>
          </div>
        </div>
      </header>

      <section className="mx-auto grid grid-cols-1 max-w-[1600px] gap-4 p-4 lg:grid-cols-[230px_minmax(0,1fr)_270px] xl:grid-cols-[260px_minmax(0,1fr)_310px] 2xl:grid-cols-[280px_minmax(0,1fr)_340px] lg:p-6">
        <aside className="order-2 min-w-0 space-y-4 lg:order-1">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="mb-3 text-base font-semibold text-slate-900">โหมดตามฤดูกาล</p>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {MODES.map((key) => (
                <button key={key} aria-pressed={mode === key} onClick={() => setMode(key)} className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 text-left text-base font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${mode === key ? 'border-cyan-200 bg-cyan-300/10 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'}`}>
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: SEASONAL_MODES[key].accent }} />
                  {SEASONAL_MODES[key].label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between"><p className="text-base font-semibold">ชั้นข้อมูลแนะนำ</p><span className="text-sm text-slate-600">{config.layers.length} ชั้น</span></div>
            <div className="mt-3 space-y-2">
              {config.layers.map((layer, index) => {
                const available = layerAvailable(layer.id);
                const active = layer.id !== 'unavailable' && visibleLayers[layer.id];
                return <button
                  type="button"
                  key={`${layer.id}-${layer.label}-${index}`}
                  aria-pressed={available ? active : undefined}
                  disabled={!available}
                  onClick={() => toggleLayer(layer.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-base transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${active ? 'border-cyan-200 bg-cyan-300/10 text-slate-900' : available ? 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-50' : 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500'}`}
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${active ? 'bg-emerald-400' : available ? 'bg-slate-400' : 'bg-white'}`} />
                  <span className="flex-1">{layer.label}</span>
                  <span className="text-sm font-semibold">{available ? active ? 'เปิด' : 'ปิด' : 'ไม่มีข้อมูล'}</span>
                </button>;
              })}
            </div>
            <p className="mt-3 text-sm leading-4 text-slate-500">ปุ่มที่กดได้คือชั้นข้อมูลที่แสดงบนแผนที่จริง ส่วนรายการสีเทาจะไม่ถูกจำลองขึ้นมา</p>
          </div>
        </aside>

        <div className="order-1 min-w-0 space-y-4 lg:order-2">
          <div className="grid grid-cols-2 gap-3 2xl:grid-cols-4">
            {weatherCards.map((card) => (
              <article key={card.label} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
                <p className="text-base font-semibold text-slate-600">{card.label}</p>
                <p className={`mt-2 text-3xl font-semibold ${card.tone}`}>{loading ? '…' : card.value} <span className="text-base font-semibold text-slate-600">{card.unit}</span></p>
                <p className="mt-1 text-base text-slate-700">{card.meta}</p>
                <p className="mt-2 text-sm text-slate-500">{card.source}</p>
              </article>
            ))}
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-4" aria-labelledby="forecast-heading">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div><h2 id="forecast-heading" className="text-base font-semibold">พยากรณ์เพื่อวางแผน 24–72 ชั่วโมง</h2><p className="mt-1 text-sm text-slate-600">เปรียบเทียบ ECMWF/GFS รอบเดียวกัน · ไม่ใช่ Radar หรือสถานีตรวจวัด</p></div>
              <Link href="/center/weather#nwp" className="rounded-lg border border-cyan-200 bg-cyan-300/10 px-3 py-2 text-sm font-bold text-cyan-700">เปิดรายละเอียด NWP →</Link>
            </div>
            {nwp?.consensus?.usable ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                {[0, 1, 2].map((index) => {
                  const ecmwf = nwp.models?.find((model: any) => model.id === 'ecmwf')?.windows?.[index];
                  const gfs = nwp.models?.find((model: any) => model.id === 'gfs')?.windows?.[index];
                  return <div key={ecmwf?.key ?? index} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"><strong className="text-slate-900">{ecmwf?.label}</strong><p className="mt-1 text-sky-700">ECMWF {fmt(ecmwf?.totalMm, 1)} · GFS {fmt(gfs?.totalMm, 1)} มม.</p></div>;
                })}
                <p className="sm:col-span-3 text-sm text-slate-600">{nwp.consensus.label} · รอบรัน {timeLabel(nwp.runAt)} · ความสอดคล้องไม่ใช่การรับรองความแม่นยำ</p>
              </div>
            ) : <p className="mt-4 rounded-xl border border-amber-200 bg-amber-300/10 p-3 text-sm font-bold text-amber-700">ข้อมูล ECMWF/GFS ไม่ครบหรือหมดอายุ จึงระงับการสรุปความสอดคล้อง</p>}
            <div className="mt-4 flex flex-wrap gap-2">{threeDayForecast.map((day: any) => <div key={day.time} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"><strong className="text-slate-900">{dayLabel(day.time)}</strong><span className="ml-2 text-sky-700">ฝน {fmt(day.rain, 1)} มม. ({fmt(day.rainProbability)}%)</span><span className="ml-2 text-slate-700">{fmt(day.min)}–{fmt(day.max)}°C</span></div>)}</div>
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-[900px] w-full text-left text-sm">
                <caption className="sr-only">พยากรณ์อากาศรายชั่วโมง 24 ชั่วโมงสำหรับตำบลบ่อหลวง</caption>
                <thead className="text-slate-600"><tr><th className="sticky left-0 bg-white py-2 pr-4">ตัวแปร</th>{hourlyForecast.map((hour: any) => <th key={hour.time} className="min-w-24 px-2 py-2 text-center">{hourLabel(hour.time)}</th>)}</tr></thead>
                <tbody className="divide-y divide-white/5">
                  <tr><th className="sticky left-0 bg-white py-2 pr-4 text-slate-700">โอกาสฝน</th>{hourlyForecast.map((hour: any) => <td key={hour.time} className="px-2 py-2 text-center font-bold text-sky-700">{fmt(hour.rainProbability)}%</td>)}</tr>
                  <tr><th className="sticky left-0 bg-white py-2 pr-4 text-slate-700">ปริมาณฝน</th>{hourlyForecast.map((hour: any) => <td key={hour.time} className="px-2 py-2 text-center">{fmt(hour.rain, 1)} มม.</td>)}</tr>
                  <tr><th className="sticky left-0 bg-white py-2 pr-4 text-slate-700">อุณหภูมิ</th>{hourlyForecast.map((hour: any) => <td key={hour.time} className="px-2 py-2 text-center">{fmt(hour.temperature, 1)}°</td>)}</tr>
                  <tr><th className="sticky left-0 bg-white py-2 pr-4 text-slate-700">ลม / กระโชก</th>{hourlyForecast.map((hour: any) => <td key={hour.time} className="px-2 py-2 text-center text-cyan-700">{fmt(hour.wind)}/{fmt(hour.gust)}</td>)}</tr>
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            <span>อัปเดตล่าสุด: <strong className={isStale ? 'text-rose-700' : 'text-slate-900'}>{timeLabel(payload?.fetchedAt)}{isStale ? ' · ข้อมูลเก่า' : ''}</strong></span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="เปิดปิดชั้นข้อมูลแผนที่">
              <button aria-pressed={visibleLayers.villages} onClick={() => setVisibleLayers((value) => ({ ...value, villages: !value.villages }))} className={`rounded-lg border px-3 py-1.5 font-bold ${visibleLayers.villages ? 'border-cyan-200 bg-cyan-300/10 text-cyan-700' : 'border-slate-200 text-slate-600'}`}>13 หมู่บ้าน</button>
              <button aria-pressed={visibleLayers.hotspots} onClick={() => setVisibleLayers((value) => ({ ...value, hotspots: !value.hotspots }))} className={`rounded-lg border px-3 py-1.5 font-bold ${visibleLayers.hotspots ? 'border-orange-300 bg-orange-300/10 text-orange-700' : 'border-slate-200 text-slate-600'}`}>จุดความร้อน {hotspots.length}</button>
              <button disabled={!radarFrame} aria-pressed={visibleLayers.radar} onClick={() => toggleLayer('radar')} className={`rounded-lg border px-3 py-1.5 font-bold disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 ${visibleLayers.radar ? 'border-sky-200 bg-sky-300/10 text-sky-700' : 'border-slate-200 text-slate-600'}`}>เรดาร์</button>
              <button disabled={!villageSnapshots.length} aria-pressed={visibleLayers.villageRain} onClick={() => toggleLayer('villageRain')} className={`rounded-lg border px-3 py-1.5 font-bold disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 ${visibleLayers.villageRain ? 'border-violet-200 bg-violet-300/10 text-violet-700' : 'border-slate-200 text-slate-600'}`}>ฝนรายหมู่บ้าน</button>
            </div>
          </div>

          <section aria-label="คำอธิบายแผนที่" className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-semibold text-teal-800">สถานการณ์ที่กำลังติดตาม</p>
                <h2 className="text-lg font-bold text-slate-900">{config.label}</h2>
              </div>
              <Link href="/radar" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800">เปิดเรดาร์เต็มจอ <span aria-hidden="true">↗</span></Link>
            </div>
            <div className="rounded-b-xl border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-semibold">
                {boundary && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-6 border-t-[3px]" style={{ borderColor: config.accent }} />ขอบเขตตำบล</span>}
                {visibleLayers.villages && villageBoundaries && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-1 w-6 rounded bg-[linear-gradient(90deg,#0d9488_33%,#d97706_33%_66%,#9333ea_66%)]" />เส้นสีแยกหมู่บ้าน</span>}
                {visibleLayers.villages && visibleLayers.villageRain && villageSnapshots.length > 0 && <span>สีพื้นแสดงระดับคัดกรองฝนรายหมู่บ้าน</span>}
                {visibleLayers.radar && radarFrame && <span className="text-sky-800">ภาพเรดาร์ {timeLabel(new Date(radarFrame.time * 1000).toISOString())}</span>}
              </div>
              <p className="mt-1">ขอบเขตแสดงในระดับตำบลและหมู่บ้าน ใช้ระบุตำแหน่งรายแปลงหรืออาคารไม่ได้</p>
            </div>
          </section>
          <div className="relative isolate h-[460px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 lg:h-[620px]">
            <MapContainer center={[18.1633, 98.3744]} zoom={12} minZoom={8} maxZoom={18} zoomControl className="h-full w-full">
              <MapFocus feature={selectedVillageFeature} />
              <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}" attribution="Tiles © Esri" />
              {visibleLayers.radar && radarFrame && <TileLayer
                key={radarFrame.path}
                url={`${radarFrame.host}${radarFrame.path}/256/{z}/{x}/{y}/4/1_1.png`}
                opacity={0.62}
                maxNativeZoom={7}
                maxZoom={18}
                attribution="Radar © RainViewer"
              />}
              {visibleLayers.landslide && landslide && <GeoJSON data={landslide} style={(feature: any) => landslideFeatureStyle(feature?.properties) as any} />}
              {visibleLayers.villages && villageBoundaries && <GeoJSON
                data={villageBoundaries}
                key={`${mode}-${selectedVillage ?? 'all'}-${visibleLayers.villageRain}-${villageSnapshots.length}`}
                style={(feature: any) => {
                  const name = feature?.properties?.own_villag;
                  const snapshot = snapshotsByVillage.get(VILLAGE_IDS.get(name) ?? '');
                  const villageColor = feature?.properties?.fill ?? FALLBACK_VILLAGE_COLOR;
                  const fillColor = visibleLayers.villageRain && snapshot ? RISK_COLORS[snapshot.risk_level] ?? RISK_COLORS.unknown : villageColor;
                  return name === selectedVillage
                    ? { color: villageColor, weight: 4, opacity: 1, fillColor, fillOpacity: 0.42 }
                    : { color: villageColor, weight: 2.2, opacity: 0.95, fillColor, fillOpacity: visibleLayers.villageRain && snapshot ? 0.28 : 0.14 };
                }}
                onEachFeature={(feature: any, layer: any) => {
                  const name = feature?.properties?.own_villag ?? 'เขตหมู่บ้าน';
                  layer.bindTooltip(name, { sticky: true, direction: 'top' });
                  if (name !== 'เขตหมู่บ้าน') layer.on('click', () => setSelectedVillage(name));
                }}
              />}
              {boundary && <GeoJSON data={boundary} style={{ color: config.accent, weight: 3, fillColor: config.accent, fillOpacity: 0.08 }} />}
              {visibleLayers.hotspots && hotspots.map((hotspot: any, index: number) => <CircleMarker
                key={`${hotspot.id ?? hotspot.latitude}-${hotspot.longitude}-${index}`}
                center={[hotspot.latitude, hotspot.longitude]}
                radius={8}
                pathOptions={{ color: '#fff7ed', weight: 2, fillColor: '#f97316', fillOpacity: 0.9 }}
              ><Popup><div className="text-base text-slate-900"><strong>จุดความร้อนจากดาวเทียม</strong><br />ห่างจากจุดกลางบ่อหลวง {fmt(hotspot.distanceKm, 1)} กม.<br />ดาวเทียม: {hotspot.satellite ?? 'ไม่ระบุ'}<br />วันที่ตรวจพบ: {hotspot.acquiredDate ?? 'ไม่ระบุ'}<br />แหล่งข้อมูล: GISTDA</div></Popup></CircleMarker>)}
              {visibleLayers.wind && typeof current?.wind_speed_10m === 'number' && <CircleMarker center={[18.166, 98.377]} radius={10} pathOptions={{ color: '#cffafe', weight: 2, fillColor: '#06b6d4', fillOpacity: 0.85 }}><Popup><div className="text-base text-slate-900"><strong>ลม ณ จุดอ้างอิงตำบล</strong><br />{fmt(current.wind_speed_10m)} กม./ชม. จากทิศ {windCompass(current.wind_direction_10m)}<br />กระโชก {fmt(current.wind_gusts_10m)} กม./ชม.<br />แบบจำลอง Open-Meteo ไม่ใช่ค่ารายหมู่บ้าน</div></Popup></CircleMarker>}
              {visibleLayers.air && typeof air?.pm2_5 === 'number' && <CircleMarker center={[18.1605, 98.3715]} radius={10} pathOptions={{ color: '#fef3c7', weight: 2, fillColor: '#f59e0b', fillOpacity: 0.85 }}><Popup><div className="text-base text-slate-900"><strong>คุณภาพอากาศ ณ จุดอ้างอิงตำบล</strong><br />PM2.5 {fmt(air.pm2_5, 1)} µg/m³ · PM10 {fmt(air.pm10, 1)} µg/m³<br />ค่าประเมิน CAMS ไม่ใช่สถานีตรวจวัด</div></Popup></CircleMarker>}
              {(visibleLayers.temperature || visibleLayers.humidity || visibleLayers.uv || visibleLayers.visibility) && typeof current?.temperature_2m === 'number' && <CircleMarker center={[18.1633, 98.3744]} radius={10} pathOptions={{ color: '#ffedd5', weight: 2, fillColor: '#f97316', fillOpacity: 0.85 }}><Popup><div className="text-base text-slate-900"><strong>แบบจำลอง ณ จุดอ้างอิงตำบล</strong><br />อุณหภูมิ {fmt(current.temperature_2m, 1)}°C · รู้สึก {fmt(current.apparent_temperature, 1)}°C<br />ความชื้น {fmt(current.relative_humidity_2m)}% · UV สูงสุด {fmt(daily?.uv_index_max?.[0], 1)}<br />ไม่ใช่ค่ารายหมู่บ้าน</div></Popup></CircleMarker>}
            </MapContainer>
          </div>

        </div>

        <aside className="order-3 min-w-0 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3"><div><p className="text-base font-semibold">สรุปเพื่อการตัดสินใจ</p><p className="mt-1 text-sm text-slate-600">คำแนะนำสำหรับประชาชน</p></div><span className={`rounded-lg px-2 py-1 text-sm font-bold ${screening.level === 'warning' ? 'bg-rose-400/10 text-rose-700' : screening.level === 'watch' ? 'bg-amber-400/10 text-amber-700' : 'bg-emerald-400/10 text-emerald-700'}`}>{screening.label}</span></div>
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3" aria-label={`ความพร้อมข้อมูล ${quality.score} จาก 100`}>
              <div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-slate-900">ความพร้อมของข้อมูล</span><span className={`text-base font-semibold ${quality.level === 'high' ? 'text-emerald-700' : quality.level === 'medium' ? 'text-amber-700' : 'text-rose-700'}`}>{quality.score}/100</span></div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white"><div className={`h-full ${quality.level === 'high' ? 'bg-emerald-400' : quality.level === 'medium' ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${quality.score}%` }} /></div>
              <p className="mt-2 text-sm font-bold text-slate-700">{quality.label}</p>
              <p className="mt-1 text-sm leading-4 text-slate-500">คะแนนนี้วัดความครบถ้วนและความสดของข้อมูล ไม่ใช่คะแนนความแม่นยำของพยากรณ์</p>
              {quality.limitations.length ? <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-amber-700">{quality.limitations.map((item) => <li key={item}>{item}</li>)}</ul> : null}
            </div>
            <ol className="mt-4 space-y-3">
              {config.priorities.map((item, index) => <li key={item} className="flex gap-3 text-base leading-relaxed text-slate-800"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-50 text-sm font-semibold">{index + 1}</span>{item}</li>)}
            </ol>
            {screening.reasons.length > 0 && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-300/8 p-3"><p className="text-sm font-semibold text-amber-700">เหตุผลที่ระบบคัดกรอง</p><ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-amber-700">{screening.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>}
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-300/8 p-3 text-sm leading-relaxed text-amber-700">ข้อมูลพยากรณ์และดาวเทียมใช้สนับสนุนการตัดสินใจ ไม่ใช่ค่าตรวจวัดภาคพื้นดิน ณ ทุกหมู่บ้าน</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">สถานะนี้เป็นการคัดกรองอัตโนมัติเบื้องต้น ไม่ใช่ประกาศเตือนภัยอย่างเป็นทางการ เจ้าหน้าที่ต้องตรวจสอบก่อนเผยแพร่</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between"><div><p className="text-base font-semibold">13 หมู่บ้าน</p><p className="mt-1 text-sm text-slate-500">สีหน้าชื่อใช้ตรงกับเส้นขอบบนแผนที่</p></div><Link href="/radar" className="text-sm font-bold text-cyan-700">ดูค่าฝน →</Link></div>
            <div className="mt-3 grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1">
              {VILLAGES.map((village, index) => {
                const villageColor = villageColors.get(village) ?? FALLBACK_VILLAGE_COLOR;
                return <button
                  key={village}
                  aria-pressed={selectedVillage === village}
                  onClick={() => setSelectedVillage((value) => value === village ? null : village)}
                  className={`flex items-center rounded-lg border px-2.5 py-2 text-left text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${selectedVillage === village ? 'bg-slate-50 text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-50'}`}
                  style={selectedVillage === village ? { borderColor: villageColor, boxShadow: `inset 0 0 0 1px ${villageColor}55` } : undefined}
                ><span aria-hidden="true" className="mr-2 h-3 w-3 shrink-0 rounded-sm border border-slate-200" style={{ backgroundColor: villageColor }} /><span><span className="mr-1 text-slate-500">{index + 1}</span>{village}</span></button>;
              })}
            </div>
            {selectedVillage ? <div className="mt-4 rounded-xl border border-cyan-200 bg-cyan-300/5 p-3">
              <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold text-cyan-700">{selectedVillage}</p><span className="text-sm font-bold text-slate-600">{selectedVillageSnapshot ? 'SNAPSHOT รายหมู่บ้าน' : 'ยังไม่มี SNAPSHOT'}</span></div>
              {selectedVillageSnapshot ? <div className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-800">
                <span>ฝน 1 ชม.<strong className="block text-base text-slate-900">{fmt(selectedVillageSnapshot.rain_1h_mm, 1)} มม.</strong></span>
                <span>ฝน 3 ชม.<strong className="block text-base text-slate-900">{fmt(selectedVillageSnapshot.rain_3h_mm, 1)} มม.</strong></span>
                <span>ฝน 24 ชม.<strong className="block text-base text-slate-900">{fmt(selectedVillageSnapshot.rain_24h_mm, 1)} มม.</strong></span>
                <span>ดัชนีคัดกรอง<strong className="block text-base text-slate-900">{fmt(selectedVillageSnapshot.risk_index, 0)}</strong></span>
                <p className="col-span-2 text-sm leading-4 text-slate-600">แบบจำลองจาก {selectedVillageSnapshot.sample_count} จุด · coverage {fmt(selectedVillageSnapshot.sample_coverage * 100, 0)}% · confidence {selectedVillageSnapshot.confidence} · {timeLabel(selectedVillageSnapshot.observed_at)}</p>
              </div> : <p className="mt-2 text-sm leading-5 text-amber-700">ระบบไม่คัดลอกค่ากลางตำบลมาเป็นค่าหมู่บ้าน เมื่อไม่มี snapshot จะแสดงว่าไม่มีข้อมูลแทน</p>}
            </div> : null}
          </div>

          <div className="rounded-xl border border-violet-200 bg-violet-300/5 p-4">
            <p className="text-base font-semibold text-slate-900">งานปฏิบัติการและประวัติอนุมัติ</p>
            <p className="mt-2 text-sm leading-5 text-slate-700">รายการเสนอเตือน การอนุมัติ และการปฏิเสธเปิดดูได้หลังเข้าสู่ระบบ Staff Portal พร้อม MFA และตรวจ Role ฝั่ง server</p>
            <Link href="/admin" className="mt-3 inline-flex rounded-lg border border-violet-200 bg-violet-300/10 px-3 py-2 text-sm font-semibold text-violet-700">เปิด Staff Portal →</Link>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-base font-semibold">สถานะแหล่งข้อมูล</p>
            <div className="mt-3 space-y-2">
              {sourceRows.length ? sourceRows.map((source, index) => <div key={`${source.source}-${index}`} className="rounded-lg bg-slate-50 px-3 py-2 text-sm"><div className="flex items-center justify-between gap-3"><span className="truncate text-slate-700">{source.source}{typeof source.count === 'number' ? ` · ${source.count} จุด` : ''}</span><span className={`font-bold ${source.state === 'ready' ? 'text-emerald-700' : source.state === 'unconfigured' ? 'text-amber-700' : 'text-rose-700'}`}>{source.state === 'ready' ? 'พร้อมใช้' : source.state === 'unconfigured' ? 'ยังไม่ตั้งค่า' : 'ขัดข้อง'}</span></div><p className="mt-1 text-sm text-slate-500">{timeLabel(source.fetchedAt)}</p></div>) : <p className="text-base text-slate-600">กำลังตรวจสอบ…</p>}
            </div>
          </div>
        </aside>
      </section>
      {error && <div className="fixed bottom-4 left-1/2 z-[1500] -translate-x-1/2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-base text-rose-700">{error}</div>}
    </main>
  );
}
