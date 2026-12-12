'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import 'leaflet/dist/leaflet.css';
import { evaluateFreshness } from '@/lib/radar/data-freshness';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';
import { validateAndNormalizeVillageGeoJson, validatePolygonFeatureCollection } from '@/lib/radar/geojson-validation';
import { parseForecastApiResponse } from '@/lib/radar/open-meteo-adapter';
import { parseOpenMeteoOutlookApiResponse } from '@/lib/radar/open-meteo-outlook-adapter';
import { parseRainViewerMetadata } from '@/lib/radar/rainviewer-adapter';
import { getRiskLevelDefinition, RISK_CONFIG, RISK_LEVELS } from '@/lib/radar/threshold-config';
import type { DataSourceStatus, RadarFrame, RadarMetadata } from '@/lib/radar/types';
import type { AlertState } from '@/lib/radar/alert-state-machine';
import { compareFreshRainForecasts } from '@/lib/radar/forecast-model-comparison';
import {
  parseMetNorwayApiResponse,
  sumMetNorwayRain3h,
  aggregateMetNorwayDailyRain,
} from '@/lib/radar/met-norway-adapter';
import { buildLongRangeOutlook } from '@/lib/radar/long-range-outlook';
import { selectNextForecastHours } from '@/lib/radar/forecast-window';
import { summarizeTambonRisk } from '@/lib/radar/spatial-summary';
import { landslideFeatureStyle } from '@/lib/radar/landslide-style';
import {
  clampAnimationFrameMs,
  selectEffectiveRadarQuality,
} from '@/lib/radar/radar-render-policy';
import {
  aggregateVillageForecasts,
  chunkItems,
  createVillageSamplePlans,
  flattenSamplePlans,
} from '@/lib/radar/village-forecast';
import {
  detectRadarQuality,
  isRadarTileBlocked,
  pruneRadarFrameCache,
} from '@/components/radar/radarClientCache';
import { ClickableMap, MapRefBinder, MapScale } from '@/components/radar/MapRuntimeControls';
import { parsePublicGaugeStatus, type PublicGaugeStatus } from '@/lib/radar/gauge-status';
import { buildRadarViewSearch, parseRadarView } from '@/lib/radar/radar-view-url';
import { buildRadarSituationReport } from '@/lib/radar/report-export';

/* ═══════════════════════════ SUPABASE ═══════════════════════════ */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = getBrowserSupabaseClient();

const MapContainer = dynamic(() => import('react-leaflet').then((m) => m.MapContainer), { ssr: false });
const TileLayer = dynamic(() => import('react-leaflet').then((m) => m.TileLayer), { ssr: false });
const GeoJSON = dynamic(() => import('react-leaflet').then((m) => m.GeoJSON), { ssr: false });
const Marker = dynamic(() => import('react-leaflet').then((m) => m.Marker), { ssr: false });
const Popup = dynamic(() => import('react-leaflet').then((m) => m.Popup), { ssr: false });
const SmoothRadar = dynamic(() => import('@/components/radar/RadarOverlay'), { ssr: false });

/* ═══════════════════════════ CONFIG ═══════════════════════════ */
const TZ = 'Asia/Bangkok';
const RV_SCHEME_DEFAULT = 4;
type Quality = import('@/components/radar/radarClientCache').RadarQuality;
const isPageVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible';

const toDate = (value: Date | number | null | undefined) =>
  value == null ? null : typeof value === 'number' ? new Date(value) : value;
const fmtTime = (value: Date | number | null | undefined) => {
  const date = toDate(value);
  return date ? date.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '--:--';
};
const fmtDate = (value: Date | number | null | undefined) => {
  const date = toDate(value);
  return date ? date.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }) : '-';
};
const fmtDateInput = (value: Date | number | null | undefined) => {
  const date = toDate(value);
  if (!date || !Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TZ,
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};
/* ═══════════════════════ BASEMAPS ═══════════════════════ */
const BASEMAPS = {
  light: { name: 'ถนน', swatch: 'bg-[#E5E7EB]', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', subdomains: '', maxNativeZoom: 16, attr: 'Tiles &copy; Esri', labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}' },
  terrain: { name: 'ภูมิประเทศ', swatch: 'bg-[#8F9779]', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', subdomains: '', maxNativeZoom: 19, attr: 'Tiles &copy; Esri', labels: '' },
  satellite: { name: 'ดาวเทียม', swatch: 'bg-[#2D4C1E]', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', subdomains: '', maxNativeZoom: 19, attr: 'Tiles &copy; Esri, Maxar', labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}' },
  dark: { name: 'กลางคืน', swatch: 'bg-[#111319]', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', subdomains: '', maxNativeZoom: 16, attr: 'Tiles &copy; Esri', labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}' },
} as const;
type BasemapId = keyof typeof BASEMAPS;

/* ═══════════════════════ GEO HELPERS ═══════════════════════ */
const ringsOf = (g: any): number[][][] =>
  !g ? [] : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];

const pointInPolygon = (lng: number, lat: number, g: any) => {
  let inside = false;
  for (const ring of ringsOf(g))
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
};

const NAME_KEYS = ['name_th', 'NAME_TH', 'village', 'VILLAGE', 'name', 'NAME', 'ban', 'BAN', 'vill_name', 'Name', 'title', 'zone', 'ZONE'];
const MOO_KEYS = ['moo', 'MOO', 'Moo', 'mu', 'MU', 'village_no', 'VILLAGE_NO', 'no', 'NO', 'id', 'ID', 'block', 'BLOCK', 'gid'];
const getMoo = (p: any = {}, i = 0) => {
  for (const k of MOO_KEYS) if (p?.[k] != null && `${p[k]}`.trim() !== '') return `${p[k]}`.replace(/[^0-9]/g, '') || `${i + 1}`;
  return `${i + 1}`;
};
const getName = (p: any = {}, i = 0) => {
  for (const k of NAME_KEYS) if (p?.[k] && `${p[k]}`.trim() !== '') return `${p[k]}`;
  return `หมู่ ${getMoo(p, i)}`;
};
const getIdx = (f: any) => (f?.properties?.__idx ?? 0) as number;

/* ═══════════════════ เกณฑ์เตือนภัย ═══════════════════ */
const LEVELS = RISK_LEVELS.filter((level) => level.key !== 'unknown').map((level) => ({
  ...level,
  act: level.recommendedActions[0],
}));

const RAIN_BANDS = [
  { label: 'ฝนหนักมาก', dbz: '≥ 55', c: '#A800A8' },
  { label: 'ฝนหนัก', dbz: '44 – 55', c: '#E81010' },
  { label: 'ฝนปานกลาง', dbz: '31 – 44', c: '#FFD700' },
  { label: 'ฝนเล็กน้อย', dbz: '15 – 31', c: '#00C400' },
];
const SCHEMES = [
  { v: 2, t: 'Universal Blue' }, { v: 3, t: 'TITAN' }, { v: 4, t: 'Weather Channel' },
  { v: 6, t: 'NEXRAD III' }, { v: 7, t: 'Rainbow' }, { v: 8, t: 'Dark Sky' },
];

const initialSourceStatus = (source: string): DataSourceStatus => ({
  state: 'idle',
  source,
  timestamp: null,
  freshness: null,
  error: null,
});

/* ═══════════════════════════ PAGE ═══════════════════════════ */
class RadarBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error('Radar switched to basic map', error); }
  render() { return this.state.failed ? <BasicRadar /> : this.props.children; }
}

function BasicRadar() {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('กำลังโหลดเรดาร์');
  const [gis, setGis] = useState('กำลังโหลดขอบเขต');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let map: import('leaflet').Map | undefined;
    let expiry: number | undefined;
    const timeout = window.setTimeout(() => {
      controller.abort();
      setStatus((value) => value === 'กำลังโหลดเรดาร์' ? 'เรดาร์ไม่พร้อม' : value);
      setGis((value) => value === 'กำลังโหลดขอบเขต' ? 'ขอบเขตไม่พร้อม' : value);
    }, 20000);
    const read = async (path: string) => {
      const response = await fetch(path, { signal, cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    };
    void import('leaflet').then((L) => {
      if (!host.current || signal.aborted) return;
      const view = L.map(host.current).setView([18.1633, 98.3744], 11);
      map = view;
      L.tileLayer(BASEMAPS.terrain.url, { attribution: BASEMAPS.terrain.attr, maxZoom: 18 }).addTo(view);
      void read('/geojson/block.json').then((data) => {
        if (signal.aborted) return;
        const villages = validateAndNormalizeVillageGeoJson(data);
        const borders = L.geoJSON(villages as unknown as GeoJSON.FeatureCollection, {
          style: { color: '#173d78', weight: 2, fill: false },
          onEachFeature(feature, layer) {
            const label = document.createElement('span');
            label.textContent = feature.properties.name_th;
            layer.bindTooltip(label, { permanent: true, direction: 'center' });
          },
        });
        borders.addTo(view);
        view.fitBounds(borders.getBounds(), { padding: [15, 15] });
        setGis('13 หมู่บ้าน');
      }).catch(() => setGis('ขอบเขตไม่พร้อม'));
      void read('/api/radar/frames').then((data) => {
        if (signal.aborted) return;
        const frames = parseRainViewerMetadata(data).observedFrames;
        const frame = frames[frames.length - 1];
        const time = frame.time * 1000;
        const remaining = time + RISK_CONFIG.freshness.radarStaleAfterMinutes * 60000 - Date.now();
        if (!Number.isFinite(remaining) || remaining <= 0 || time > Date.now()) {
          setStatus('เวลาเรดาร์ไม่เป็นปัจจุบัน จึงซ่อนภาพ');
          return;
        }
        const tiles = L.tileLayer('/api/radar' + frame.path + '/512/{z}/{x}/{y}/4/1_1.png',
          { maxNativeZoom: 7, maxZoom: 18, opacity: 0.7, attribution: 'RainViewer' });
        let failed = false;
        tiles.on('tileerror', () => { failed = true; setStatus('ภาพเรดาร์โหลดไม่ครบ'); });
        tiles.on('load', () => {
          if (!failed && view.hasLayer(tiles)) setStatus('RainViewer · ' + fmtDate(time) + ' ' + fmtTime(time) + ' น.');
        });
        tiles.addTo(view);
        expiry = window.setTimeout(() => {
          tiles.remove();
          setStatus('ภาพเก่าแล้ว กดโหลดใหม่');
        }, remaining);
      }).catch(() => setStatus('เรดาร์ไม่พร้อม'));
    }).catch(() => { setStatus('เปิดแผนที่ไม่ได้'); setGis(''); });
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
      window.clearTimeout(expiry);
      map?.remove();
    };
  }, []);
  return <main className="flex h-dvh flex-col bg-slate-950 text-white">
    <header className="flex flex-wrap items-center gap-3 p-4">
      <h1 className="font-bold">บ่อหลวง · เรดาร์สำรอง</h1>
      <span role="status">{status} · {gis}</span>
      <button className="rounded bg-blue-600 px-4 py-2" onClick={() => window.location.reload()}>โหลดใหม่</button>
      <button className="underline" onClick={() => window.location.assign('/radar')}>เปิดหน้าหลักอีกครั้ง</button>
      <p className="w-full text-sm text-amber-200">แสดงภาพตรวจวัดเท่านั้น ไม่มีการคำนวณคำเตือน หากภาพโหลดไม่ครบจะสรุปว่าไม่มีฝนไม่ได้</p>
    </header>
    <div className="min-h-0 flex-1" ref={host} />
  </main>;
}

export default function RadarPage() {
  const [basic, setBasic] = useState<boolean | null>(null);
  useEffect(() => setBasic(new URLSearchParams(window.location.search).get('mode') === 'basic'), []);
  if (basic === null) return <main className="min-h-screen bg-slate-950 p-6 text-white">กำลังเปิดแผนที่บ่อหลวง…</main>;
  return basic ? <BasicRadar /> : <RadarBoundary><FullRadar /></RadarBoundary>;
}

function FullRadar() {
  const [geoBoluang, setGeoBoluang] = useState<any>(null);
  const [geoBlock, setGeoBlock] = useState<any>(null);
  const [geoLandslide, setGeoLandslide] = useState<any>(null);
  const [radarData, setRadarData] = useState<RadarMetadata | null>(null);
  const [radarStatus, setRadarStatus] = useState<DataSourceStatus>(() => initialSourceStatus('RainViewer'));
  const [forecastStatus, setForecastStatus] = useState<DataSourceStatus>(() => initialSourceStatus('Open-Meteo'));
  const [metNorwayStatus, setMetNorwayStatus] = useState<DataSourceStatus>(() => initialSourceStatus('MET Norway'));
  const [outlookStatus, setOutlookStatus] = useState<DataSourceStatus>(() => initialSourceStatus('แนวโน้ม 7–9 วัน'));
  const [geoJsonStatus, setGeoJsonStatus] = useState<DataSourceStatus>(() => initialSourceStatus('GeoJSON เทศบาลตำบลบ่อหลวง'));
  const [gaugeSourceStatus, setGaugeSourceStatus] = useState<DataSourceStatus>(() => initialSourceStatus('สถานีจริง STN0583'));
  const [gaugeStatus, setGaugeStatus] = useState<PublicGaugeStatus | null>(null);

  const [currentFrameIndex, setCurrentFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);        // เริ่มแบบหยุด กันยิง tile รัวตอนเปิดหน้า
  const [speed, setSpeed] = useState(1100);
  const [blockedNow, setBlockedNow] = useState(false);

  const [mapStyle, setMapStyle] = useState<BasemapId>('light');
  const [showRadar, setShowRadar] = useState(true);
  const [radarOpacity, setRadarOpacity] = useState(0.72);
  const [radarQuality, setRadarQuality] = useState<Quality>('bilinear');
  const [radarGain, setRadarGain] = useState(1);
  const [colorScheme, setColorScheme] = useState(RV_SCHEME_DEFAULT);
  const [showBoluang, setShowBoluang] = useState(true);
  const [showBlock, setShowBlock] = useState(true);
  const [showRisk, setShowRisk] = useState(true);
  const [showGaugeStation, setShowGaugeStation] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showLandslide, setShowLandslide] = useState(false);
  const [landslideStatus, setLandslideStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [reloadToken, setReloadToken] = useState(0);
  const [healthStatus, setHealthStatus] = useState<{ status: 'ok' | 'degraded' | 'loading'; checks?: Record<string, { status: string }> }>({ status: 'loading' });

  const [isLayerMenuOpen, setIsLayerMenuOpen] = useState(true);
  const [isTablePanelOpen, setIsTablePanelOpen] = useState(true);
  const [isLegendOpen, setIsLegendOpen] = useState(true);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [isLocatingPosition, setIsLocatingPosition] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [scope, setScope] = useState<'village' | 'tambon' | 'station'>('village');
  const [mapZoom, setMapZoom] = useState(12);

  const [clickedLocation, setClickedLocation] = useState<{ lat: number; lng: number; isCurrentPosition: boolean } | null>(null);
  const [forecastData, setForecastData] = useState<any>(null);
  const [isFetchingForecast, setIsFetchingForecast] = useState(false);
  const [isPointLinkCopied, setIsPointLinkCopied] = useState(false);
  const [selectedVillage, setSelectedVillage] = useState<any>(null);

  const [villageRisk, setVillageRisk] = useState<any[]>([]);
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskUpdatedAt, setRiskUpdatedAt] = useState<Date | null>(null);
  const [dismissedSig, setDismissedSig] = useState('');

  const [isTopHeaderVisible, setIsTopHeaderVisible] = useState(true);
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const [realStats, setRealStats] = useState({ totalVisits: 0, totalUniqueVisitors: 0, todayVisits: 0, todayUniqueVisitors: 0, isLoading: true, error: null as string | null });

  const mapRef = useRef<any>(null);
  const detailCloseRef = useRef<HTMLButtonElement | null>(null);
  const statsCloseRef = useRef<HTMLButtonElement | null>(null);
  const statsReturnFocusRef = useRef<HTMLElement | null>(null);
  const fcAbortRef = useRef<AbortController | null>(null);
  const riskAbortRef = useRef<AbortController | null>(null);
  const radarAbortRef = useRef<AbortController | null>(null);
  const lastForegroundRefreshRef = useRef(Date.now());
  const initialUrlAppliedRef = useRef(false);
  const alertStatesRef = useRef(new Map<string, AlertState>());
  const center = { lat: 18.1633, lng: 98.3744 };

  useEffect(() => { setRadarQuality(detectRadarQuality()); }, []);
  const effectiveRadarQuality = selectEffectiveRadarQuality(radarQuality, isPlaying);

  /* เฝ้าสถานะ rate-limit */
  useEffect(() => {
    const t = setInterval(() => setBlockedNow(isRadarTileBlocked()), 1000);
    return () => clearInterval(t);
  }, []);

  /* หยุดเล่นอัตโนมัติเมื่อโดนจำกัด */
  useEffect(() => { if (blockedNow && isPlaying) setIsPlaying(false); }, [blockedNow, isPlaying]);

  /* โหลด GeoJSON + รายการเฟรมเรดาร์ */
  useEffect(() => {
    const geoAbort = new AbortController();
    setGeoJsonStatus((previous) => ({ ...previous, state: 'loading', error: null }));
    Promise.all([
      fetch('/geojson/boluang.json', { signal: geoAbort.signal }).then(async (response) => {
        if (!response.ok) throw new Error(`ขอบเขตตำบล HTTP ${response.status}`);
        return validatePolygonFeatureCollection(await response.json());
      }),
      fetch('/geojson/block.json', { signal: geoAbort.signal }).then(async (response) => {
        if (!response.ok) throw new Error(`ขอบเขตหมู่บ้าน HTTP ${response.status}`);
        return validateAndNormalizeVillageGeoJson(await response.json());
      }),
    ]).then(([tambon, villages]) => {
      if (geoAbort.signal.aborted) return;
      const timestamp = new Date().toISOString();
      setGeoBoluang(tambon);
      setGeoBlock(villages);
      setGeoJsonStatus({ state: 'fresh', source: 'GeoJSON เทศบาลตำบลบ่อหลวง', timestamp, freshness: null, error: null });
    }).catch((error: unknown) => {
      if (geoAbort.signal.aborted) return;
      setGeoJsonStatus((previous) => ({
        ...previous,
        state: 'error',
        error: error instanceof Error ? error.message : 'โหลด GeoJSON ไม่สำเร็จ',
      }));
    });

    const loadRadar = async (forceRefresh = false) => {
      radarAbortRef.current?.abort();
      const controller = new AbortController();
      radarAbortRef.current = controller;
      setRadarStatus((previous) => ({ ...previous, state: 'loading', error: null }));
      try {
        const radarUrl = forceRefresh ? `/api/radar/frames?refresh=${Date.now()}` : '/api/radar/frames';
        const response = await fetch(radarUrl, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error(`Radar metadata HTTP ${response.status}`);
        const metadata = parseRainViewerMetadata(await response.json());
        const latestObserved = metadata.observedFrames[metadata.observedFrames.length - 1];
        const freshness = evaluateFreshness(latestObserved.time * 1000, {
          staleAfterMinutes: RISK_CONFIG.freshness.radarStaleAfterMinutes,
          expireAfterMinutes: RISK_CONFIG.freshness.radarExpireAfterMinutes,
        });
        if (controller.signal.aborted) return;
        pruneRadarFrameCache(metadata.frames.map((frame) => frame.path));
        setRadarData(metadata);
        setRadarStatus({
          state: freshness.status === 'fresh' ? 'fresh' : 'stale',
          source: metadata.source,
          timestamp: freshness.observedAt,
          freshness,
          error: null,
        });
        setCurrentFrameIndex((previous) => forceRefresh
          ? metadata.pastCount - 1
          : Math.min(previous, metadata.frames.length - 1));
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setRadarStatus((previous) => ({
          ...previous,
          state: 'error',
          error: error instanceof Error ? error.message : 'โหลดข้อมูลเรดาร์ไม่สำเร็จ',
        }));
      }
    };

    void loadRadar(true);
    const timer = setInterval(() => { if (isPageVisible()) void loadRadar(); }, 5 * 60 * 1000);
    return () => {
      clearInterval(timer);
      geoAbort.abort();
      radarAbortRef.current?.abort();
    };
  }, [reloadToken]);

  /* รีเฟรชข้อมูลปฏิบัติการเมื่อผู้ใช้กลับมาที่แท็บ โดยกัน event ซ้ำระยะสั้น */
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastForegroundRefreshRef.current < 30_000) return;
      lastForegroundRefreshRef.current = now;
      setReloadToken((token) => token + 1);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  /* สถานีตรวจวัดจริง: อ่านผ่าน Edge Function ที่คืนเฉพาะข้อมูล public-safe */
  useEffect(() => {
    const controller = new AbortController();
    const loadGaugeStatus = async () => {
      setGaugeSourceStatus((previous) => ({ ...previous, state: 'loading', error: null }));
      try {
        if (!supabaseUrl || !supabasePublishableKey) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อสถานีตรวจวัด');
        const response = await fetch(`${supabaseUrl}/functions/v1/ingest-thaiwater-rain`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
          headers: {
            apikey: supabasePublishableKey,
            Authorization: `Bearer ${supabasePublishableKey}`,
          },
        });
        if (!response.ok) throw new Error(`สถานีตรวจวัด HTTP ${response.status}`);
        const parsed = parsePublicGaugeStatus(await response.json());
        const freshness = evaluateFreshness(parsed.station.observedAt, {
          staleAfterMinutes: RISK_CONFIG.freshness.gaugeStaleAfterMinutes,
          expireAfterMinutes: RISK_CONFIG.freshness.gaugeExpireAfterMinutes,
        });
        if (controller.signal.aborted) return;
        setGaugeStatus(parsed);
        setGaugeSourceStatus({
          state: freshness.status === 'fresh' && parsed.station.qualityFlag !== 'suspect_stale' ? 'fresh' : 'stale',
          source: `สถานีจริง ${parsed.station.code}`,
          timestamp: parsed.station.observedAt,
          freshness,
          error: parsed.ingestion.status === 'failed' ? 'การดึงข้อมูลรอบล่าสุดไม่สำเร็จ' : null,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        setGaugeSourceStatus((previous) => ({
          ...previous,
          state: 'error',
          error: error instanceof Error ? error.message : 'โหลดข้อมูลสถานีตรวจวัดไม่สำเร็จ',
        }));
      }
    };
    void loadGaugeStatus();
    const timer = window.setInterval(() => { if (isPageVisible()) void loadGaugeStatus(); }, 15 * 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [reloadToken]);

  useEffect(() => {
    if (!showLandslide || geoLandslide) return;
    const controller = new AbortController();
    setLandslideStatus('loading');
    fetch('/geojson/boluang_landslide_risk.json', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`พื้นที่เสี่ยงดินถล่ม HTTP ${response.status}`);
        return validatePolygonFeatureCollection(await response.json());
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setGeoLandslide(data);
        setLandslideStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setLandslideStatus('error');
      });
    return () => controller.abort();
  }, [geoLandslide, showLandslide]);

  useEffect(() => {
    const controller = new AbortController();
    const loadHealth = async () => {
      try {
        const response = await fetch('/api/health', { signal: controller.signal, cache: 'no-store' });
        const payload = await response.json();
        if (!controller.signal.aborted) setHealthStatus({ status: payload.status === 'ok' ? 'ok' : 'degraded', checks: payload.checks });
      } catch {
        if (!controller.signal.aborted) setHealthStatus({ status: 'degraded' });
      }
    };
    void loadHealth();
    const timer = window.setInterval(() => { if (isPageVisible()) void loadHealth(); }, 2 * 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [reloadToken]);

  /* ความเสี่ยงรายหมู่บ้าน: สุ่มแบบปรับตามพื้นที่ 5–12 จุด / polygon */
  const computeVillageRisk = useCallback(async (fc: any) => {
    const features = fc?.features || [];
    if (!features.length) return;
    riskAbortRef.current?.abort();
    const controller = new AbortController();
    riskAbortRef.current = controller;
    setRiskLoading(true);
    setForecastStatus((previous) => ({ ...previous, state: 'loading', error: null }));
    setMetNorwayStatus((previous) => ({ ...previous, state: 'loading', error: null }));
    setOutlookStatus((previous) => ({ ...previous, state: 'loading', error: null }));
    try {
      const plans = createVillageSamplePlans(features);
      if (plans.some((plan) => plan.points.length < RISK_CONFIG.villageSampling.minPoints)) {
        throw new Error(`ไม่สามารถสร้างจุดตัวแทนอย่างน้อย ${RISK_CONFIG.villageSampling.minPoints} จุดให้ครบทุกหมู่บ้าน`);
      }
      const samples = flattenSamplePlans(plans);
      const batches = chunkItems(samples, 25);
      const representativePoints = plans.map((plan) => plan.points[0]);
      const metNorwayResultPromise = (async () => {
        const latitude = representativePoints.map((point) => point[1].toFixed(5)).join(',');
        const longitude = representativePoints.map((point) => point[0].toFixed(5)).join(',');
        const response = await fetch(`/api/forecast/met-norway?latitude=${latitude}&longitude=${longitude}&refresh=${Date.now()}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(`MET Norway HTTP ${response.status}`);
        return parseMetNorwayApiResponse(await response.json());
      })().then((data) => ({ data, error: null as Error | null }))
        .catch((error: unknown) => ({
          data: null,
          error: error instanceof Error ? error : new Error('MET Norway response ไม่ถูกต้อง'),
        }));
      const outlookResultPromise = (async () => {
        const latitude = representativePoints.map((point) => point[1].toFixed(4)).join(',');
        const longitude = representativePoints.map((point) => point[0].toFixed(4)).join(',');
        const response = await fetch(`/api/forecast/outlook?latitude=${latitude}&longitude=${longitude}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(`Outlook HTTP ${response.status}`);
        return parseOpenMeteoOutlookApiResponse(await response.json());
      })().then((data) => ({ data, error: null as Error | null }))
        .catch((error: unknown) => ({
          data: null,
          error: error instanceof Error ? error : new Error('ข้อมูลแนวโน้มไม่ถูกต้อง'),
        }));
      const forecasts = await Promise.all(batches.map(async (batch) => {
        const latitude = batch.map((point) => point.latitude.toFixed(5)).join(',');
        const longitude = batch.map((point) => point.longitude.toFixed(5)).join(',');
        const response = await fetch(`/api/forecast?latitude=${latitude}&longitude=${longitude}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
        return parseForecastApiResponse(await response.json());
      }));
      const fetchedAt = new Date(Math.min(...forecasts.map((forecast) => Date.parse(forecast.fetchedAt)))).toISOString();
      const freshness = evaluateFreshness(fetchedAt, {
        staleAfterMinutes: RISK_CONFIG.freshness.forecastStaleAfterMinutes,
        expireAfterMinutes: RISK_CONFIG.freshness.forecastExpireAfterMinutes,
      });
      let rows = aggregateVillageForecasts({
        features,
        plans,
        locations: forecasts.flatMap((forecast) => forecast.locations),
        freshness,
        fetchedAt,
        previousAlerts: alertStatesRef.current,
      }).map((row) => ({ ...row, peak: fmtTime(row.peakTime) }));
      const [metNorwayResult, outlookResult] = await Promise.all([metNorwayResultPromise, outlookResultPromise]);
      if (controller.signal.aborted) return;
      if (metNorwayResult.data) {
        const metFreshness = evaluateFreshness(metNorwayResult.data.fetchedAt, {
          staleAfterMinutes: RISK_CONFIG.freshness.metNorwayStaleAfterMinutes,
          expireAfterMinutes: RISK_CONFIG.freshness.metNorwayExpireAfterMinutes,
        });
        rows = rows.map((row, index) => ({
          ...row,
          forecastComparison: compareFreshRainForecasts(
            row.representativeRain3h,
            sumMetNorwayRain3h(metNorwayResult.data?.locations[index]),
            freshness.status === 'fresh',
            metFreshness.status === 'fresh',
            RISK_CONFIG.forecastAgreement,
          ),
          metNorwayFetchedAt: metNorwayResult.data?.fetchedAt,
        }));
        setMetNorwayStatus({
          state: metFreshness.status === 'fresh' ? 'fresh' : 'stale',
          source: 'MET Norway',
          timestamp: metNorwayResult.data.fetchedAt,
          freshness: metFreshness,
          error: null,
        });
      } else {
        setMetNorwayStatus((previous) => ({
          ...previous,
          state: 'error',
          error: metNorwayResult.error?.message ?? 'MET Norway ไม่พร้อมใช้งาน',
        }));
      }
      if (outlookResult.data) {
        const outlookFreshness = evaluateFreshness(outlookResult.data.fetchedAt, {
          staleAfterMinutes: RISK_CONFIG.freshness.outlookStaleAfterMinutes,
          expireAfterMinutes: RISK_CONFIG.freshness.outlookExpireAfterMinutes,
        });
        const metOutlookFreshness = evaluateFreshness(metNorwayResult.data?.fetchedAt ?? null, {
          staleAfterMinutes: RISK_CONFIG.freshness.metNorwayStaleAfterMinutes,
          expireAfterMinutes: RISK_CONFIG.freshness.metNorwayExpireAfterMinutes,
        });
        const outlookUsable = outlookFreshness.status !== 'expired' && outlookFreshness.status !== 'unknown';
        const metOutlookUsable = metOutlookFreshness.status === 'fresh';
        rows = rows.map((row, index) => {
          const primary = outlookResult.data?.locations[index];
          const reference = aggregateMetNorwayDailyRain(metOutlookUsable ? metNorwayResult.data?.locations[index] : undefined);
          const baseDate = primary?.days[0]?.date;
          return {
            ...row,
            longRangeOutlook: outlookUsable && baseDate ? buildLongRangeOutlook(
              baseDate,
              (primary?.days ?? []).map((day) => ({
                date: day.date,
                primaryRainMm: day.precipitationMm,
                referenceRainMm: reference.get(day.date) ?? null,
                precipitationProbabilityPct: day.precipitationProbabilityPct,
                temperatureMinC: day.temperatureMinC,
                temperatureMaxC: day.temperatureMaxC,
                windGustMaxKmh: day.windGustMaxKmh,
              })),
              RISK_CONFIG.longRangeOutlook,
            ) : [],
          };
        });
        setOutlookStatus({
          state: outlookFreshness.status === 'fresh' ? 'fresh' : 'stale',
          source: 'Open-Meteo + MET Norway (planning outlook)',
          timestamp: outlookResult.data.fetchedAt,
          freshness: outlookFreshness,
          error: outlookUsable ? null : 'ข้อมูลแนวโน้มหมดอายุและถูกระงับการแสดงผล',
        });
      } else {
        setOutlookStatus((previous) => ({
          ...previous,
          state: 'error',
          error: outlookResult.error?.message ?? 'แนวโน้ม 7–9 วันไม่พร้อมใช้งาน',
        }));
      }
      if (controller.signal.aborted) return;
      alertStatesRef.current = new Map(rows.map((row) => [row.id, row.alertState]));
      setVillageRisk(rows);
      setSelectedVillage((previous: any) => previous ? rows.find((row) => row.id === previous.id) ?? null : null);
      setRiskUpdatedAt(new Date(fetchedAt));
      setForecastStatus({
        state: freshness.status === 'fresh' ? 'fresh' : 'stale',
        source: 'Open-Meteo',
        timestamp: fetchedAt,
        freshness,
        error: null,
      });
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      setMetNorwayStatus((previous) => previous.state === 'loading' ? {
        ...previous,
        state: 'error',
        error: 'ยกเลิกการตรวจสอบไขว้เพราะข้อมูลพยากรณ์หลักไม่พร้อม',
      } : previous);
      setOutlookStatus((previous) => previous.state === 'loading' ? {
        ...previous,
        state: 'error',
        error: 'ยกเลิกแนวโน้มระยะไกลเพราะข้อมูลพยากรณ์หลักไม่พร้อม',
      } : previous);
      setForecastStatus((previous) => ({
        ...previous,
        state: 'error',
        error: error instanceof Error ? error.message : 'ประมวลผลพยากรณ์ไม่สำเร็จ',
      }));
    } finally {
      if (riskAbortRef.current === controller) setRiskLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!geoBlock) return;
    computeVillageRisk(geoBlock);
    const t = setInterval(() => { if (isPageVisible()) void computeVillageRisk(geoBlock); }, 10 * 60 * 1000);
    return () => clearInterval(t);
  }, [geoBlock, computeVillageRisk]);

  useEffect(() => () => {
    riskAbortRef.current?.abort();
    fcAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!selectedVillage) return;
    detailCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedVillage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedVillage]);

  const openStatsModal = useCallback(() => {
    statsReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIsStatsModalOpen(true);
  }, []);

  const closeStatsModal = useCallback(() => setIsStatsModalOpen(false), []);

  useEffect(() => {
    if (!isStatsModalOpen) return;
    statsCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeStatsModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      statsReturnFocusRef.current?.focus();
    };
  }, [closeStatsModal, isStatsModalOpen]);

  const riskByIdx = useMemo(() => {
    const m = new Map<number, any>();
    villageRisk.forEach((v) => m.set(v.featureIndex, v));
    return m;
  }, [villageRisk]);

  const tambonSummary = useMemo(() => geoBlock
    ? summarizeTambonRisk(villageRisk, geoBlock.features)
    : null, [villageRisk, geoBlock]);

  const alertVillages = useMemo(() => villageRisk.filter((v) =>
    v.alertState?.notificationStatus === 'awaiting_human_approval' &&
    ['warning', 'danger', 'critical'].includes(v.alertState.current)
  ), [villageRisk]);
  const alertSig = useMemo(() => alertVillages.map((v) => `${v.id}:${v.alertState.current}`).join('|'), [alertVillages]);
  const alertForecastFresh = forecastStatus.state === 'fresh' && evaluateFreshness(forecastStatus.timestamp, {
    staleAfterMinutes: RISK_CONFIG.freshness.forecastStaleAfterMinutes,
    expireAfterMinutes: RISK_CONFIG.freshness.forecastExpireAfterMinutes,
  }).status === 'fresh';
  const showAlert = alertForecastFresh && alertVillages.length > 0 && alertSig !== dismissedSig;
  const operationalSummary = useMemo(() => {
    const topVillage = villageRisk[0] ?? null;
    const comparisons = villageRisk
      .map((v) => v.forecastComparison)
      .filter((comparison) => comparison && comparison.agreement !== 'unavailable');
    const lowAgreementCount = comparisons.filter((comparison) => comparison.agreement === 'low').length;
    const mediumAgreementCount = comparisons.filter((comparison) => comparison.agreement === 'medium').length;
    const agreement = !comparisons.length ? 'unavailable' : lowAgreementCount > 0 ? 'low' : mediumAgreementCount > 0 ? 'medium' : 'high';
    return {
      topVillage,
      agreement,
      comparedVillageCount: comparisons.length,
    };
  }, [villageRisk]);

  /* สถิติผ่าน RPC */
  useEffect(() => {
    if (!isStatsModalOpen) return;
    (async () => {
      setRealStats((p) => ({ ...p, isLoading: true, error: null }));
      try {
        if (!supabase) throw new Error('Supabase ยังไม่ได้ตั้งค่า');
        const { data, error } = await supabase.rpc('get_visit_stats');
        if (error) throw error;
        const s = Array.isArray(data) ? data[0] : data;
        setRealStats({
          totalVisits: Number(s?.total_visits || 0),
          totalUniqueVisitors: Number(s?.unique_visitors || 0),
          todayVisits: Number(s?.today_visits || 0),
          todayUniqueVisitors: Number(s?.today_unique || 0),
          isLoading: false,
          error: null,
        });
      } catch (error: unknown) {
        setRealStats((p) => ({
          ...p,
          isLoading: false,
          error: error instanceof Error ? error.message : 'โหลดสถิติไม่สำเร็จ',
        }));
      }
    })();
  }, [isStatsModalOpen]);

  /* player */
  useEffect(() => {
    let iv: any;
    if (isPlaying && radarData?.frames?.length) {
      iv = setInterval(() => {
        if (!isPageVisible() || isRadarTileBlocked()) return;
        setCurrentFrameIndex((p) => (p + 1 >= radarData.frames.length ? 0 : p + 1));
      }, clampAnimationFrameMs(speed));
    }
    return () => clearInterval(iv);
  }, [isPlaying, radarData, speed]);

  const handleMapClick = useCallback(async (
    lat: number,
    lng: number,
    focusPoint = false,
    isCurrentPosition = focusPoint,
    focusZoom?: number,
  ) => {
    setClickedLocation({ lat, lng, isCurrentPosition });
    setIsPointLinkCopied(false);
    setIsFetchingForecast(true);
    setForecastData(null);

    if (focusPoint) {
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      mapRef.current?.flyTo([lat, lng], focusZoom ?? 17, {
        animate: !reduceMotion,
        duration: reduceMotion ? 0 : 1.15,
      });
    }

    if (!isCurrentPosition) {
      const zoom = focusZoom ?? mapRef.current?.getZoom?.() ?? mapZoom;
      const search = buildRadarViewSearch({ latitude: lat, longitude: lng, zoom });
      window.history.replaceState(null, '', `${window.location.pathname}${search}${window.location.hash}`);
    }

    const hitFeat = focusPoint ? null : (geoBlock?.features || []).find((f: any) => pointInPolygon(lng, lat, f.geometry));
    setSelectedVillage(hitFeat ? riskByIdx.get(getIdx(hitFeat)) || null : null);

    fcAbortRef.current?.abort();
    const ac = new AbortController();
    fcAbortRef.current = ac;

    try {
      const [primaryResult, referenceResult] = await Promise.allSettled([
        fetch(`/api/forecast?latitude=${lat}&longitude=${lng}`, { signal: ac.signal, cache: 'no-store' })
          .then(async (response) => {
            if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
            return parseForecastApiResponse(await response.json());
          }),
        fetch(`/api/forecast/met-norway?latitude=${lat}&longitude=${lng}&refresh=${Date.now()}`, { signal: ac.signal, cache: 'no-store' })
          .then(async (response) => {
            if (!response.ok) throw new Error(`MET Norway HTTP ${response.status}`);
            return parseMetNorwayApiResponse(await response.json());
          }),
      ]);
      if (primaryResult.status === 'rejected') throw primaryResult.reason;
      const payload = primaryResult.value;
      const d = payload.locations[0];
      const now = Date.now();
      const hours = selectNextForecastHours(
        d.hourly.time,
        d.hourly.precipitation,
        d.hourly.precipitationProbability,
        now,
      );
      const complete = hours.every((hour) => hour.rain != null);
      const total = complete ? hours.reduce((sum, hour) => sum + (hour.rain as number), 0) : null;
      const referenceRain3h = referenceResult.status === 'fulfilled'
        ? sumMetNorwayRain3h(referenceResult.value.locations[0])
        : null;
      const primaryFresh = evaluateFreshness(payload.fetchedAt, {
        staleAfterMinutes: RISK_CONFIG.freshness.forecastStaleAfterMinutes,
        expireAfterMinutes: RISK_CONFIG.freshness.forecastExpireAfterMinutes,
      }).status === 'fresh';
      const referenceFresh = referenceResult.status === 'fulfilled' && evaluateFreshness(referenceResult.value.fetchedAt, {
        staleAfterMinutes: RISK_CONFIG.freshness.metNorwayStaleAfterMinutes,
        expireAfterMinutes: RISK_CONFIG.freshness.metNorwayExpireAfterMinutes,
      }).status === 'fresh';
      const comparison = compareFreshRainForecasts(
        total,
        referenceRain3h,
        primaryFresh,
        referenceFresh,
        RISK_CONFIG.forecastAgreement,
      );
      if (!ac.signal.aborted) setForecastData({
        isRaining: total != null ? total > 0.5 : null,
        totalRain: total,
        hours,
        source: payload.source,
        fetchedAt: payload.fetchedAt,
        primaryRain3h: total,
        referenceRain3h,
        comparison,
        referenceError: referenceResult.status === 'rejected' ? 'MET Norway ไม่พร้อมเปรียบเทียบ' : null,
        error: complete ? null : 'ข้อมูลฝนรายชั่วโมงไม่ครบถ้วน',
      });
    } catch (e: any) {
      if (e?.name !== 'AbortError') setForecastData({ error: e?.message || 'โหลดพยากรณ์ไม่สำเร็จ', hours: [] });
    }
    finally { if (!ac.signal.aborted) setIsFetchingForecast(false); }
  }, [geoBlock, mapZoom, riskByIdx]);

  useEffect(() => {
    if (initialUrlAppliedRef.current) return;
    const view = parseRadarView(window.location.search);
    if (!view || !mapRef.current) return;
    initialUrlAppliedRef.current = true;
    void handleMapClick(view.latitude, view.longitude, true, false, view.zoom);
  }, [handleMapClick]);

  const clearSelectedPoint = useCallback(() => {
    setClickedLocation(null);
    setForecastData(null);
    setIsPointLinkCopied(false);
    if (parseRadarView(window.location.search)) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
    }
  }, []);

  const copySelectedPointLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setIsPointLinkCopied(true);
    } catch {
      setIsPointLinkCopied(false);
    }
  }, []);

  const flyToVillage = useCallback((v: any) => {
    setSelectedVillage(v);
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    mapRef.current?.flyTo([v.centroid[1], v.centroid[0]], 15, {
      animate: !reduceMotion,
      duration: reduceMotion ? 0 : 1.2,
    });
    setIsSheetOpen(false);
  }, []);

  const fitOperationalBoundary = useCallback(() => {
    const points = (geoBoluang?.features ?? []).flatMap((feature: any) =>
      ringsOf(feature.geometry).flatMap((ring) => ring.map(([lng, lat]) => [lat, lng])),
    );
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (points.length) mapRef.current?.fitBounds(points, { padding: [24, 24], maxZoom: 14, animate: !reduceMotion });
    else mapRef.current?.flyTo([center.lat, center.lng], 12, { animate: !reduceMotion, duration: reduceMotion ? 0 : 1.2 });
  }, [geoBoluang]);

  const locateCurrentPosition = useCallback(() => {
    setLocationError(null);
    setSelectedVillage(null);

    if (!navigator.geolocation) {
      setLocationError('อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง');
      return;
    }

    setIsLocatingPosition(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setIsLocatingPosition(false);
        void handleMapClick(coords.latitude, coords.longitude, true);
      },
      (error) => {
        setIsLocatingPosition(false);
        if (error.code === error.PERMISSION_DENIED) {
          setLocationError('ไม่สามารถเข้าถึงตำแหน่งได้ กรุณาอนุญาต Location ในเบราว์เซอร์');
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setLocationError('ไม่พบตำแหน่งปัจจุบัน กรุณาตรวจสอบ GPS หรือเครือข่าย');
        } else {
          setLocationError('ค้นหาตำแหน่งนานเกินไป กรุณาลองใหม่');
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  }, [handleMapClick]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, select, textarea, [contenteditable="true"]')) return;
      const key = event.key.toLowerCase();
      if (key === 'c') {
        event.preventDefault();
        locateCurrentPosition();
      } else if (event.key === 'Home') {
        event.preventDefault();
        fitOperationalBoundary();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        mapRef.current?.zoomIn();
      } else if (event.key === '-') {
        event.preventDefault();
        mapRef.current?.zoomOut();
      } else if (key === 'r') {
        event.preventDefault();
        setReloadToken((token) => token + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fitOperationalBoundary, locateCurrentPosition]);

  const getRainText = (mm: number) => {
    if (mm <= 0.1) return { text: 'ไม่มีฝน', color: 'text-gray-400', icon: '☀️' };
    if (mm <= 2.5) return { text: 'ฝนเล็กน้อย', color: 'text-green-400', icon: '🌦️' };
    if (mm <= 10) return { text: 'ฝนปานกลาง', color: 'text-yellow-400', icon: '🌧️' };
    return { text: 'ฝนตกหนัก', color: 'text-red-500', icon: '⛈️' };
  };

  const fmtNumber = (value: number | null | undefined, digits = 1) =>
    typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—';

  const agreementText = (agreement: string | undefined) => agreement === 'high' ? 'สอดคล้องสูง' :
    agreement === 'medium' ? 'สอดคล้องปานกลาง' : agreement === 'low' ? 'แตกต่างมาก' : 'ข้อมูลไม่พอเปรียบเทียบ';

  const leaflet = useMemo(() => typeof window !== 'undefined' ? require('leaflet') : null, []);
  const customPinIcon = useMemo(() => leaflet
    ? leaflet.divIcon({
        className: 'bg-transparent border-none',
        html: `<div class="relative flex items-center justify-center w-8 h-8"><div class="absolute inset-0 bg-blue-500 rounded-full blur-[4px] opacity-60 animate-ping"></div><div class="relative w-5 h-5 bg-[#38bdf8] border-2 border-white rounded-full shadow-lg z-10"></div></div>`,
        iconSize: [32, 32], iconAnchor: [16, 16],
      })
    : null, [leaflet]);

  const gaugeStationIcon = useMemo(() => leaflet
    ? leaflet.divIcon({
        className: 'bg-transparent border-none',
        html: `<div class="relative flex h-11 w-11 items-center justify-center" aria-hidden="true">
          <div class="absolute inset-0 rounded-full border border-cyan-200/65 bg-cyan-300/15 shadow-[0_0_22px_rgba(34,211,238,.75)]"></div>
          <div class="absolute inset-[5px] rounded-full border-2 border-white bg-gradient-to-br from-cyan-300 to-emerald-400 shadow-lg"></div>
          <svg class="relative z-10 h-5 w-5 text-[#062238]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3.5S6.8 9.3 6.8 14a5.2 5.2 0 0 0 10.4 0C17.2 9.3 12 3.5 12 3.5Z" />
            <path d="M9.4 14.4a2.8 2.8 0 0 0 2.8 2.7" />
          </svg>
        </div>`,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
        popupAnchor: [0, -20],
      })
    : null, [leaflet]);

  const blockStyle = useCallback((feature: any) => {
    const v = riskByIdx.get(getIdx(feature));
    if (!showRisk || !v) return { color: '#F59E0B', weight: 1.2, fill: false, opacity: 0.6 };
    const isSel = selectedVillage?.id === v.id;
    return {
      color: isSel ? '#FFFFFF' : v.level.color, weight: isSel ? 3 : 1.6,
      fillColor: v.level.color, fillOpacity: v.level.key === 'normal' ? 0.1 : 0.38, opacity: 0.95,
    };
  }, [riskByIdx, showRisk, selectedVillage]);

  const onEachBlock = useCallback((feature: any, layer: any) => {
    const i = getIdx(feature);
    const v = riskByIdx.get(i);
    const name = getName(feature.properties, i);
    layer.unbindTooltip?.();
    if (showLabels)
      layer.bindTooltip(
        `<div><b>${name}</b>${v ? ` · <span style="color:${v.level.color}">${fmtNumber(v.rain3h)} มม.</span>` : ''}</div>`,
        { permanent: showRisk, direction: 'center', className: 'village-label' }
      );
    layer.off('click');
    layer.on('click', (e: any) => { e?.originalEvent?.stopPropagation?.(); if (v) flyToVillage(v); });
  }, [riskByIdx, showLabels, showRisk, flyToVillage]);

  const activeFrame: RadarFrame | null = radarData?.frames?.[currentFrameIndex] || null;
  const selectedFrameDate = fmtDateInput(activeFrame ? activeFrame.time * 1000 : null);
  const availableFrameDates = useMemo(() => Array.from(new Set(
    (radarData?.frames ?? []).map((frame) => fmtDateInput(frame.time * 1000)),
  )), [radarData]);
  const framesForSelectedDate = useMemo(() => (radarData?.frames ?? [])
    .map((frame, index) => ({ frame, index }))
    .filter(({ frame }) => fmtDateInput(frame.time * 1000) === selectedFrameDate),
  [radarData, selectedFrameDate]);
  const selectFrameDate = useCallback((date: string) => {
    const candidates = (radarData?.frames ?? [])
      .map((frame, index) => ({ frame, index }))
      .filter(({ frame }) => fmtDateInput(frame.time * 1000) === date);
    if (!candidates.length) return;
    const currentTime = activeFrame?.time ?? candidates[candidates.length - 1].frame.time;
    const closest = candidates.reduce((best, candidate) => (
      Math.abs(candidate.frame.time - currentTime) < Math.abs(best.frame.time - currentTime) ? candidate : best
    ));
    setIsPlaying(false);
    setCurrentFrameIndex(closest.index);
  }, [activeFrame?.time, radarData]);
  const isNowcast = activeFrame?.kind === 'nowcast';
  const latestPast = radarData?.observedFrames?.[radarData.observedFrames.length - 1];
  const minutesAgo = latestPast ? Math.round((Date.now() - latestPast.time * 1000) / 60000) : null;
  const frameOffset = radarData ? (currentFrameIndex - (radarData.pastCount - 1)) * 10 : 0;
  const currentRadarFreshness = radarStatus.timestamp ? evaluateFreshness(radarStatus.timestamp, {
    staleAfterMinutes: RISK_CONFIG.freshness.radarStaleAfterMinutes,
    expireAfterMinutes: RISK_CONFIG.freshness.radarExpireAfterMinutes,
  }) : null;
  const radarExpired = currentRadarFreshness?.status === 'expired';
  const radarUnavailable = radarStatus.state === 'error' || radarExpired;
  const isStale = radarStatus.state === 'stale' || radarUnavailable || currentRadarFreshness?.status === 'stale';
  const radarLayerBadge = radarStatus.state === 'loading' ? 'กำลังโหลด' :
    radarStatus.state === 'error' ? 'ไม่พร้อม' : radarExpired ? 'หมดอายุ' :
      isStale ? 'ข้อมูลเก่า' : 'LIVE';
  const radarLayerBadgeTone = radarUnavailable ? 'danger' : isStale ? 'warning' : 'good';
  const observedMarkerPosition = radarData && radarData.frames.length > 1
    ? ((radarData.pastCount - 1) / (radarData.frames.length - 1)) * 100
    : 100;
  const bm = BASEMAPS[mapStyle];
  const gaugeLayerBadge = gaugeSourceStatus.state === 'fresh' ? 'พร้อมใช้' :
    gaugeSourceStatus.state === 'stale' ? 'ข้อมูลเก่า' :
    gaugeSourceStatus.state === 'error' ? 'ไม่พร้อม' : 'กำลังโหลด';

  /* ═══════════ UI PARTS ═══════════ */
  const LayerToggle = ({ label, checked, onChange, badge, badgeTone = 'info', disabled = false }: any) => (
    <div className={`flex items-center justify-between group py-1 ${disabled ? 'opacity-55' : ''}`}>
      <label className={`flex items-center space-x-3 flex-1 min-w-0 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
        <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} className="ops-checkbox shrink-0" />
        <span className="text-[12px] font-medium text-[#D1D5DB] group-hover:text-white truncate">{label}</span>
      </label>
      {badge && <span className={`ml-2 shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold ${
        badgeTone === 'good' ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-300' :
          badgeTone === 'warning' ? 'border-amber-300/35 bg-amber-300/10 text-amber-200' :
            badgeTone === 'danger' ? 'border-red-300/35 bg-red-300/10 text-red-200' :
              'border-[#4178F3]/30 bg-[#4178F3]/15 text-[#4178F3]'
      }`}>{badge}</span>}
    </div>
  );

  const DataStatusBadge = ({ status, compactLabel }: { status: DataSourceStatus; compactLabel?: string }) => {
    const fresh = status.freshness && status.timestamp ? evaluateFreshness(status.timestamp, {
      staleAfterMinutes: status.freshness.staleAfterMinutes,
      expireAfterMinutes: status.freshness.expireAfterMinutes,
    }) : null;
    const freshnessState = fresh?.status;
    const effectiveState = status.state === 'fresh' && freshnessState && freshnessState !== 'fresh' ? 'stale' : status.state;
    const isExpired = freshnessState === 'expired';
    const state = effectiveState === 'loading' ? 'กำลังโหลด' : effectiveState === 'fresh' ? 'พร้อมใช้' :
      isExpired ? 'หมดอายุ' : effectiveState === 'stale' ? 'ข้อมูลเก่า' : effectiveState === 'error' ? 'ผิดพลาด' : 'รอข้อมูล';
    const color = effectiveState === 'fresh' ? '#22C55E' : effectiveState === 'loading' ? '#38BDF8' :
      effectiveState === 'idle' ? '#94A3B8' : isExpired || effectiveState === 'error' ? '#EF4444' : '#F97316';
    const detail = status.error || (fresh?.ageMinutes != null
      ? `${Math.round(fresh.ageMinutes)} นาทีที่แล้ว`
      : status.timestamp ? fmtTime(new Date(status.timestamp)) : 'ยังไม่มีเวลาอ้างอิง');
    const compactState = effectiveState === 'fresh'
      ? `✓${fresh?.ageMinutes != null ? ` ${Math.round(fresh.ageMinutes)}น.` : ''}`
      : isExpired ? '× หมดอายุ'
        : effectiveState === 'stale' ? '⚠ เก่า'
          : effectiveState === 'error' ? '× ผิดพลาด'
            : effectiveState === 'loading' ? '… โหลด'
              : '— รอ';
    return (
      <div title={`${status.source}: ${state} · ${detail}`} aria-label={`${status.source} ${state} ${detail}`} className={`liquid-bar flex shrink-0 items-center rounded-full whitespace-nowrap ${compactLabel ? 'gap-1 px-2 py-1.5 text-[10px]' : 'gap-1.5 px-3 py-1.5 text-[11px]'}`}>
        <span className="w-2 h-2 rounded-full ring-2 ring-white/10" style={{ background: color }} aria-hidden="true" />
        <span className="text-[#E1E9F7]">{compactLabel ?? status.source}</span>
        <span className="font-semibold" style={{ color }}>{compactLabel ? compactState : state}</span>
        {!compactLabel && fresh?.ageMinutes != null && <span className="font-mono text-[#AEBBD0]">· {Math.round(fresh.ageMinutes)} นาที</span>}
      </div>
    );
  };

  const forecastDisplayFresh = forecastStatus.state === 'fresh' &&
    evaluateFreshness(forecastStatus.timestamp, {
      staleAfterMinutes: RISK_CONFIG.freshness.forecastStaleAfterMinutes,
      expireAfterMinutes: RISK_CONFIG.freshness.forecastExpireAfterMinutes,
    }).status === 'fresh';
  const metComparisonFresh = metNorwayStatus.state === 'fresh' && forecastDisplayFresh &&
    evaluateFreshness(metNorwayStatus.timestamp, {
      staleAfterMinutes: RISK_CONFIG.freshness.metNorwayStaleAfterMinutes,
      expireAfterMinutes: RISK_CONFIG.freshness.metNorwayExpireAfterMinutes,
    }).status === 'fresh';

  const exportRadarReport = useCallback(() => {
    const refreshStatus = (status: DataSourceStatus): DataSourceStatus => {
      if (!status.freshness || !status.timestamp) return status;
      const freshness = evaluateFreshness(status.timestamp, {
        staleAfterMinutes: status.freshness.staleAfterMinutes,
        expireAfterMinutes: status.freshness.expireAfterMinutes,
      });
      return {
        ...status,
        freshness,
        state: status.state === 'error' ? 'error' : freshness.status === 'fresh' ? 'fresh' : 'stale',
      };
    };
    const report = buildRadarSituationReport({
      radarData,
      radarStatus: refreshStatus(radarStatus),
      forecastStatus: refreshStatus(forecastStatus),
      metNorwayStatus: refreshStatus(metNorwayStatus),
      gaugeStatus,
      gaugeSourceStatus: refreshStatus(gaugeSourceStatus),
      villages: villageRisk,
    });
    const blob = new Blob([`${JSON.stringify(report, null, 2)}\n`], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bo-luang-radar-report-${report.generatedAt.replace(/[:.]/g, '-')}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [forecastStatus, gaugeSourceStatus, gaugeStatus, metNorwayStatus, radarData, radarStatus, villageRisk]);

  const RankTable = ({ height = 'h-[320px]' }: any) => (
    <div className="w-full text-[12px]">
      <div className="flex font-bold text-[#8B94A5] border-b border-[#333946] pb-2.5 mb-1">
        <div className="w-7 text-center">#</div><div className="w-1.5 mr-2" />
        <div className="flex-1 pl-1">หมู่บ้าน</div>
        <div className="w-14 text-right text-[#4178F3]">ฝน 3 ชม.</div>
        <div className="w-12 text-right">ดัชนี</div>
        <div className="w-12 text-right pr-1">Peak</div>
      </div>
      <div className={`overflow-y-auto ${height} ops-scroll pr-2`}>
        {riskLoading && !villageRisk.length ? (
          <div className="py-10 text-center text-[#8B94A5] text-[12px] animate-pulse">กำลังประมวลผลรายหมู่บ้าน...</div>
        ) : villageRisk.length ? (
          villageRisk.map((v, i) => (
            <button key={v.id} onClick={() => flyToVillage(v)}
              className={`w-full flex items-center text-left text-[#D1D5DB] py-2.5 border-b border-white/5 hover:bg-white/8 cursor-pointer rounded-xl px-1.5 transition-colors ${selectedVillage?.id === v.id ? 'bg-white/10 ring-1 ring-[#75C5FF]/40' : ''}`}
              aria-label={`เปิดรายละเอียด ${v.name} ระดับ${v.level.name} ฝนคาดการณ์ 3 ชั่วโมง ${fmtNumber(v.rain3h)} มิลลิเมตร`}>
              <div className="w-7 text-center text-[#8B94A5] font-mono">{i + 1}</div>
              <div className="w-1.5 h-6 rounded-full mr-2 shrink-0" style={{ background: v.level.color, boxShadow: `0 0 8px ${v.level.glow}` }} />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-[#E5E7EB] truncate">{v.name}</div>
                <div className="text-[11px] text-[#AEBBD0]">หมู่ {v.moo} · {v.level.name}</div>
              </div>
              <div className="w-14 text-right font-mono text-white font-bold">{fmtNumber(v.rain3h)}</div>
              <div className="w-12 text-right font-mono text-[#8B94A5]">{fmtNumber(v.riskIndex)}</div>
              <div className="w-12 text-right font-mono pr-1">{v.peak}</div>
            </button>
          ))
        ) : geoJsonStatus.state === 'loading' || geoJsonStatus.state === 'idle' ? (
          <div role="status" className="py-10 text-center text-[#8B94A5] text-[12px] animate-pulse">กำลังโหลดขอบเขตและข้อมูล 13 หมู่บ้าน...</div>
        ) : geoJsonStatus.state === 'error' ? (
          <div role="alert" className="mx-2 my-6 rounded-xl border border-orange-300/35 bg-orange-300/10 p-4 text-center text-[12px] text-orange-100">
            <p>โหลดขอบเขตหมู่บ้านไม่สำเร็จ</p>
            <button onClick={() => setReloadToken((token) => token + 1)} className="mt-2 rounded-lg border border-orange-300/50 px-3 py-1.5 font-bold">ลองใหม่</button>
          </div>
        ) : (
          <div className="py-10 text-center text-[#8B94A5] text-[12px]">ยังไม่มีข้อมูลพยากรณ์ที่ผ่านการตรวจสอบ</div>
        )}
      </div>
    </div>
  );

  return (
    <div className="liquid-radar relative w-screen h-screen bg-[#E8EDF2] overflow-hidden text-white flex flex-col select-none">
      <style dangerouslySetInnerHTML={{ __html: `
        .liquid-radar {
          --glass: rgba(31, 37, 43, .97);
          --glass-strong: rgba(25, 31, 37, .98);
          --glass-soft: rgba(255, 255, 255, .075);
          --glass-line: rgba(255, 255, 255, .18);
          --glass-line-soft: rgba(255, 255, 255, .09);
          --ink: #f5f8ff;
          --muted: #aebbd0;
          --accent: #65b8ff;
          font-family: inherit;
          background:#e8edf2;
        }
        .liquid-radar::before {
          content:''; position:absolute; inset:0; z-index:1; pointer-events:none;
          background:linear-gradient(180deg,rgba(15,23,42,.02),transparent 18%,transparent 82%,rgba(15,23,42,.04));
        }
        .leaflet-container { background:#e8edf2 !important; }
        .leaflet-tile-pane, .leaflet-overlay-pane { cursor:crosshair; }
        .leaflet-control-attribution { background:rgba(7,17,31,.68) !important; backdrop-filter:blur(16px) saturate(150%); color:#aebbd0 !important; font-size:9px !important; padding:3px 8px !important; border:1px solid rgba(255,255,255,.1); border-radius:9px 0 0 0 !important; }
        .leaflet-control-attribution a { color:#65b8ff !important; }
        .ops-panel {
          background:var(--glass);
          border:1px solid rgba(255,255,255,.12); border-radius:12px;
          box-shadow:0 12px 32px rgba(15,23,42,.26), inset 0 1px 0 rgba(255,255,255,.05);
        }
        .liquid-bar {
          background:var(--glass-strong);
          border:1px solid rgba(255,255,255,.12); box-shadow:0 10px 26px rgba(15,23,42,.22);
        }
        .ops-topbar { background:rgba(255,255,255,.98); border-bottom:1px solid #d9e1ea; box-shadow:0 4px 16px rgba(15,23,42,.10); }
        .liquid-subpanel { background:rgba(255,255,255,.055) !important; border-color:var(--glass-line-soft) !important; }
        .ops-checkbox { appearance:none; width:18px; height:18px; border:1.5px solid rgba(255,255,255,.3); border-radius:6px; background:rgba(255,255,255,.06); cursor:pointer; position:relative; transition:.2s; }
        .ops-checkbox:checked { background:linear-gradient(145deg,#78c8ff,#278be8); border-color:#9bd7ff; box-shadow:0 0 14px rgba(69,166,255,.42); }
        .ops-checkbox:checked::after { content:''; position:absolute; left:3.5px; top:.5px; width:4px; height:8px; border:solid #fff; border-width:0 2px 2px 0; transform:rotate(45deg); }
        .ops-slider { -webkit-appearance:none; width:100%; height:5px; background:rgba(255,255,255,.15); border-radius:999px; outline:none; }
        .ops-slider::-webkit-slider-thumb { -webkit-appearance:none; width:17px; height:17px; border-radius:50%; background:#eef8ff; cursor:pointer; border:4px solid #3a9ff4; box-shadow:0 3px 14px rgba(0,0,0,.45),0 0 0 3px rgba(80,174,255,.18); }
        .ops-scroll::-webkit-scrollbar { width:6px; height:6px; }
        .ops-scroll::-webkit-scrollbar-track { background:transparent; }
        .ops-scroll::-webkit-scrollbar-thumb { background:rgba(255,255,255,.2); border-radius:999px; }
        .village-label { background:rgba(8,20,36,.9) !important; backdrop-filter:blur(8px); border:1px solid rgba(255,255,255,.22) !important; color:#f5f8ff !important; font-size:12px !important; padding:4px 8px !important; border-radius:9px !important; box-shadow:0 6px 18px rgba(0,0,0,.24) !important; }
        .village-label::before { display:none !important; }
        .liquid-radar button, .liquid-radar select, .liquid-radar input { font:inherit; }
        .liquid-radar button:focus-visible, .liquid-radar select:focus-visible, .liquid-radar input:focus-visible, .liquid-radar a:focus-visible { outline:2px solid #8fd1ff; outline-offset:3px; }
        .liquid-radar button { min-height:36px; }
        @keyframes fadeIn { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:none} }
        .animate-fade-in { animation: fadeIn .25s ease-out; }
        @media (max-width: 767px) {
          .liquid-bar { border-radius:0 0 18px 18px; }
          .ops-panel { border-radius:12px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-fade-in, .animate-pulse, .animate-ping, .animate-spin { animation:none !important; }
          * { scroll-behavior:auto !important; transition-duration:0.01ms !important; }
        }
      `}} />

      {/* ══ TOP BAR ══ */}
      <div className="absolute top-0 left-0 w-full h-8 z-[1999]" onMouseEnter={() => setIsTopHeaderVisible(true)} />
      <header
        className={`ops-topbar absolute top-0 left-0 w-full min-h-[72px] z-[2000] flex items-center justify-between px-3 md:px-6 py-2 transition-transform duration-500 ${isTopHeaderVisible ? 'translate-y-0' : '-translate-y-full'}`}>
        <div className="flex min-w-0 items-center space-x-3 md:space-x-4">
          <div className="w-11 h-11 md:w-12 md:h-12 bg-white rounded-full border border-[#D7E0EA] flex items-center justify-center p-1 shadow-sm shrink-0">
            <Image src="/Logogis3.png" alt="ตราสัญลักษณ์ระบบ GIS เทศบาลตำบลบ่อหลวง" width={36} height={36} priority className="w-full h-full object-contain opacity-95" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[13px] md:text-[15px] font-extrabold tracking-[-.01em] text-[#173B69]">
                BO LUANG RADAR <span className="hidden lg:inline font-semibold text-[#52657B]">· OBSERVATION & VILLAGE FORECAST</span>
              </h1>
              <span className="hidden lg:inline-flex rounded-md border border-[#BBD7F7] bg-[#EAF4FF] px-2 py-0.5 text-[8px] font-bold tracking-[.12em] text-[#1D65A6]">PUBLIC BETA</span>
              <span className="hidden xl:inline-flex rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-700">เกณฑ์ทดลอง · ยังไม่ validated</span>
            </div>
            <p className="mt-0.5 truncate text-[10px] font-bold text-amber-700 md:hidden">ข้อมูลทดลอง · ยังไม่ validated</p>
            <p className="mt-0.5 hidden truncate text-[11px] text-[#66788B] md:block">ระบบเฝ้าระวังฝนและสาธารณภัย · เทศบาลตำบลบ่อหลวง อำเภอฮอด จังหวัดเชียงใหม่</p>
          </div>
        </div>
        <div className="ml-3 flex shrink-0 items-center space-x-2">
          <div className="hidden xl:flex items-center gap-2 rounded-lg border border-[#D6E0EB] bg-[#F6F9FC] px-2.5 py-1.5">
            <label htmlFor="radar-frame-date" className="text-[10px] font-semibold text-[#64748B]">เฟรมวันที่</label>
            <input
              id="radar-frame-date"
              type="date"
              value={selectedFrameDate}
              min={availableFrameDates[0] ?? ''}
              max={availableFrameDates[availableFrameDates.length - 1] ?? ''}
              onChange={(event) => selectFrameDate(event.target.value)}
              disabled={!availableFrameDates.length}
              aria-label="เลือกวันที่เฟรมเรดาร์"
              title="เลือกได้เฉพาะวันที่ที่มีเฟรม RainViewer ในรอบปัจจุบัน"
              className="w-[128px] bg-transparent text-[11px] font-bold text-[#173B69] outline-none disabled:opacity-50"
            />
            <span className="h-4 w-px bg-[#D6E0EB]" />
            <select
              value={currentFrameIndex}
              onChange={(event) => { setIsPlaying(false); setCurrentFrameIndex(Number(event.target.value)); }}
              aria-label="เลือกเวลาเฟรมเรดาร์จากรายการ"
              className="max-w-[94px] bg-transparent font-mono text-[11px] font-bold text-[#1D65A6] outline-none"
            >
              {framesForSelectedDate.map(({ frame, index }) => (
                <option key={`${frame.path}-${index}`} value={index}>{fmtTime(frame.time * 1000)} น.</option>
              ))}
            </select>
          </div>
          <button onClick={() => setReloadToken((token) => token + 1)} className="flex items-center px-3 md:px-4 py-2 bg-white border border-[#C9D6E3] text-[#234566] hover:bg-[#F2F7FC] rounded-lg font-semibold space-x-2 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D65A6]" aria-label="โหลดข้อมูล Radar และ Forecast ใหม่" aria-keyshortcuts="R" title="รีเฟรชข้อมูล (R)">
            <svg className={`w-4 h-4 ${riskLoading ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582M20 20v-5h-.581M19.418 9A7.003 7.003 0 006 7.293M4.582 15A7.003 7.003 0 0018 16.707" /></svg>
            <span className="hidden md:inline text-[12px]">รีเฟรช</span>
          </button>
          <button onClick={exportRadarReport} className="hidden lg:flex items-center rounded-lg border border-[#C9D6E3] bg-white px-3 py-2 text-[12px] font-semibold text-[#234566] shadow-sm hover:bg-[#F2F7FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D65A6]" aria-label="ส่งออกรายงาน Radar พร้อมเวลาและรุ่นแหล่งข้อมูล" title="ส่งออกรายงาน JSON พร้อม provenance">
            ส่งออกรายงาน
          </button>
          <button onClick={openStatsModal} className="hidden sm:flex items-center px-4 py-2 bg-[#1D65A6] border border-[#15568F] text-white hover:bg-[#15568F] rounded-lg font-semibold space-x-2 shadow-sm">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2-2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
            <span className="text-[12px]">สถิติ</span>
          </button>
        </div>
      </header>
      {!isTopHeaderVisible && (
        <button onClick={() => setIsTopHeaderVisible(true)} onMouseEnter={() => setIsTopHeaderVisible(true)}
          className="liquid-bar absolute top-0 left-1/2 -translate-x-1/2 w-20 h-6 rounded-b-xl flex items-center justify-center cursor-pointer z-[1500] hover:bg-white/10">
          <div className="w-6 h-1 bg-[#8B94A5]/50 rounded-full" />
        </button>
      )}

      <div className="relative flex-1">
        {/* ══ MAP ══ */}
        <div className="absolute inset-0 z-0">
          <MapContainer center={[center.lat, center.lng]} zoom={12} maxZoom={20} minZoom={5}
            zoomControl={false} attributionControl preferCanvas className="w-full h-full">
            <MapRefBinder mapRef={mapRef} />
            <MapScale />
            <TileLayer key={mapStyle} url={bm.url} attribution={bm.attr}
              subdomains={bm.subdomains || 'abc'} maxZoom={20} maxNativeZoom={bm.maxNativeZoom} />
            {bm.labels && <TileLayer key={`${mapStyle}-lbl`} url={bm.labels} maxZoom={20} maxNativeZoom={19} pane="overlayPane" />}
            <SmoothRadar
              frame={activeFrame} frames={radarData?.frames || []} frameIndex={currentFrameIndex}
              enabled={showRadar && !radarUnavailable} opacity={radarOpacity} quality={effectiveRadarQuality}
              colorScheme={colorScheme} gain={radarGain} cutoff={6} zIndex={300}
            />
            {showBoluang && geoBoluang && <GeoJSON data={geoBoluang} style={{ color: '#FFFFFF', weight: 2, fill: false, opacity: 0.9, dashArray: '5,5' }} />}
            {showLandslide && geoLandslide && (
              <GeoJSON data={geoLandslide} style={(feature: any) => landslideFeatureStyle(feature?.properties) as any} />
            )}
            {showBlock && geoBlock && (
              <GeoJSON key={`blk-${villageRisk.length}-${showRisk}-${showLabels}-${riskUpdatedAt?.getTime()}-${selectedVillage?.id ?? 'x'}`}
                data={geoBlock} style={blockStyle as any} onEachFeature={onEachBlock} />
            )}
            {showGaugeStation && gaugeStatus && gaugeStationIcon && (
              <Marker
                position={[gaugeStatus.station.latitude, gaugeStatus.station.longitude]}
                icon={gaugeStationIcon}
                title={`สถานีตรวจวัดจริง ${gaugeStatus.station.code} ${gaugeStatus.station.name}`}
                alt={`สถานีตรวจวัดจริง ${gaugeStatus.station.code} ${gaugeStatus.station.name}`}
                riseOnHover
              >
                <Popup className="custom-popup" minWidth={280} maxWidth={320}>
                  <div className="w-[300px] overflow-hidden rounded-2xl border border-cyan-200/30 bg-[#07111f]/95 text-[#E5E7EB] shadow-[0_18px_55px_rgba(0,0,0,.55)] backdrop-blur-xl">
                    <div className="border-b border-white/10 bg-cyan-300/[.08] px-4 py-3.5">
                      <div className="flex items-start justify-between gap-3 pr-5">
                        <div>
                          <p className="text-[13px] font-extrabold text-cyan-100">สถานีตรวจวัดจริง</p>
                          <p className="mt-0.5 text-[12px] font-bold text-white">{gaugeStatus.station.code} · {gaugeStatus.station.name}</p>
                        </div>
                        <span className="rounded-md border border-emerald-200/30 bg-emerald-300/10 px-2 py-1 text-[9px] font-extrabold text-emerald-100">OBSERVED</span>
                      </div>
                    </div>
                    <div className="space-y-3 px-4 py-3.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-lg border border-white/10 bg-white/[.04] p-2.5 text-center">
                          <p className="text-[10px] text-[#AEBBD0]">ฝนจริง 1 ชม.</p>
                          <p className="mt-0.5 text-[17px] font-black text-white">{fmtNumber(gaugeStatus.measurements.rain1hMm)} <span className="text-[10px] font-medium text-[#AEBBD0]">มม.</span></p>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-white/[.04] p-2.5 text-center">
                          <p className="text-[10px] text-[#AEBBD0]">ฝนจริง 24 ชม.</p>
                          <p className="mt-0.5 text-[17px] font-black text-white">{fmtNumber(gaugeStatus.measurements.rain24hMm)} <span className="text-[10px] font-medium text-[#AEBBD0]">มม.</span></p>
                        </div>
                      </div>
                      <div className="space-y-1 text-[10.5px] leading-relaxed text-[#AEBBD0]">
                        <p>เวลาอ่านค่า: <span className="text-white">{fmtDate(new Date(gaugeStatus.station.observedAt))} {fmtTime(new Date(gaugeStatus.station.observedAt))} น.</span></p>
                        <p>หน่วยงาน: <span className="text-white">{gaugeStatus.station.agencyName ?? 'ไม่ระบุ'}</span></p>
                        <p>คุณภาพข้อมูล: <span className={gaugeStatus.station.qualityFlag === 'provisional' ? 'text-cyan-100' : 'text-orange-200'}>{gaugeStatus.station.qualityFlag === 'provisional' ? 'ข้อมูลจริงเบื้องต้น' : 'ข้อมูลล่าช้า ต้องตรวจสอบ'}</span></p>
                      </div>
                      <p className="rounded-lg border border-amber-200/25 bg-amber-300/10 p-2 text-[10.5px] font-semibold leading-relaxed text-amber-100">
                        กำลังสะสมข้อมูล · เกณฑ์ความเสี่ยงยังไม่ validated และสถานีนี้ยังไม่ใช้ยกระดับ Alert อัตโนมัติ
                      </p>
                    </div>
                  </div>
                </Popup>
              </Marker>
            )}
            <ClickableMap onMapClick={handleMapClick} onZoom={setMapZoom} />
            {clickedLocation && customPinIcon && <Marker position={[clickedLocation.lat, clickedLocation.lng]} icon={customPinIcon} />}
          </MapContainer>
        </div>

        <div aria-label="สถานะแหล่งข้อมูล เลื่อนแนวนอนเพื่อดูทั้งหมด" className="ops-scroll absolute left-[356px] right-4 top-[80px] z-[1300] hidden overflow-x-auto overscroll-x-contain px-2 pb-2 md:block xl:right-[438px]">
          <div className="flex min-w-max snap-x snap-proximity items-center justify-start gap-1.5 pr-3">
            <div className="snap-start"><DataStatusBadge status={radarStatus} compactLabel="Radar" /></div>
            <div className="snap-start"><DataStatusBadge status={forecastStatus} compactLabel="พยากรณ์" /></div>
            <div className="snap-start"><DataStatusBadge status={metNorwayStatus} compactLabel="MET" /></div>
            <div className="snap-start"><DataStatusBadge status={outlookStatus} compactLabel="D+7–9" /></div>
            <div className="snap-start"><DataStatusBadge status={gaugeSourceStatus} compactLabel="STN0583" /></div>
            <div className="snap-start"><DataStatusBadge status={geoJsonStatus} compactLabel="GIS" /></div>
          </div>
        </div>

        {mapZoom > 13 && (
          <div role="status" className="liquid-bar absolute top-[130px] md:top-[134px] left-1/2 -translate-x-1/2 z-[1290] rounded-xl px-3 py-1.5 text-[11px] text-amber-100">
            ซูมระดับรายละเอียดสูง: ขอบเขตและค่าพยากรณ์เป็นระดับหมู่บ้าน ไม่ใช่ระดับแปลงหรืออาคาร
          </div>
        )}

        {healthStatus.status === 'degraded' && (
          <div className="liquid-bar absolute top-[124px] left-1/2 -translate-x-1/2 z-[1350] w-[92%] max-w-[660px] rounded-xl border-orange-300/35 px-3 py-2 text-[11px] text-orange-100 flex items-center gap-2" role="status">
            <span aria-hidden="true">⚠️</span>
            <span className="flex-1">โหมดจำกัด: แหล่งข้อมูลบางส่วนไม่พร้อม ระบบจะไม่ใช้ข้อมูลเก่าหรือข้อมูลผิดพลาดออกสัญญาณเตือน</span>
            <button onClick={() => setReloadToken((token) => token + 1)} className="rounded-lg border border-orange-300/50 px-2 py-1 font-bold">ลองใหม่</button>
          </div>
        )}

        {radarUnavailable && (
          <div className={`liquid-bar absolute left-1/2 z-[1360] flex w-[92%] max-w-[660px] -translate-x-1/2 items-center gap-2 rounded-xl border-red-300/40 px-3 py-2 text-[11px] text-red-100 ${healthStatus.status === 'degraded' ? 'top-[170px]' : 'top-[124px]'}`} role="alert">
            <span aria-hidden="true">⛔</span>
            <span className="flex-1">ระงับการแสดง Layer เรดาร์ชั่วคราว เนื่องจากข้อมูลหมดอายุหรือแหล่งข้อมูลไม่พร้อม โปรดใช้ข้อมูลพยากรณ์และสถานีจริงโดยตรวจสอบเวลาอ้างอิง</span>
            <button onClick={() => setReloadToken((token) => token + 1)} className="rounded-lg border border-red-300/50 px-2 py-1 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-200">ลองใหม่</button>
          </div>
        )}

        {/* ══ ALERT BANNER ══ */}
        {showAlert && (
          <div className="absolute top-[132px] left-1/2 -translate-x-1/2 z-[1400] w-[92%] max-w-[680px] animate-fade-in">
            <div className="rounded-2xl border px-4 py-3 flex items-center gap-3 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,.6)]"
              style={{ background: 'rgba(26,29,36,.93)', borderColor: alertVillages[0].level.color }}>
              <span className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0" style={{ background: alertVillages[0].level.color, boxShadow: `0 0 12px ${alertVillages[0].level.glow}` }} />
              <div className="flex-1 min-w-0">
                <div className="text-[12.5px] font-extrabold" style={{ color: alertVillages[0].level.color }}>
                  ⚠️ สัญญาณประกอบการเฝ้าระวังระดับ{alertVillages[0].level.name} — {alertVillages.length} หมู่บ้าน
                </div>
                <div className="text-[11px] text-[#D1D5DB] truncate mt-0.5">
                  {alertVillages.slice(0, 3).map((v) => `${v.name} ${fmtNumber(v.rain3h, 0)} มม.`).join(' · ')}
                  {alertVillages.length > 3 ? ` และอีก ${alertVillages.length - 3} แห่ง` : ''} — ต้องให้เจ้าหน้าที่ตรวจสอบก่อนแจ้งเตือนจริง
                </div>
              </div>
              <button onClick={() => setDismissedSig(alertSig)} className="text-[#8B94A5] hover:text-white p-1 shrink-0">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
          </div>
        )}

        {/* ══ LAYER PANEL ══ */}
        {isLayerMenuOpen ? (
          <div className={`absolute top-[80px] left-3 z-[1000] w-[332px] max-h-[calc(100dvh-96px)] ${isLegendOpen ? 'lg:max-h-[calc(100dvh-364px)]' : ''} ops-panel flex-col overflow-hidden hidden md:flex`}>
            <div className="px-5 py-3.5 border-b border-white/10 flex justify-between items-center liquid-subpanel rounded-t-[22px]">
              <h3 className="text-[13px] font-bold text-[#E5E7EB] flex items-center">
                <svg className="w-4 h-4 mr-2 text-[#4178F3]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" /></svg>
                จัดการชั้นข้อมูล
              </h3>
              <button onClick={() => setIsLayerMenuOpen(false)} aria-label="ปิดแผงจัดการชั้นข้อมูล" className="text-[#8B94A5] hover:text-white">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="shrink-0 p-4 border-b border-[#333946]">
                <div className="grid grid-cols-4 gap-2.5">
                  {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
                    <button type="button" key={id} onClick={() => setMapStyle(id)} aria-pressed={mapStyle === id}
                      className={`flex flex-col items-center p-1.5 rounded-xl border cursor-pointer transition-all ${mapStyle === id ? 'bg-[#292E38] border-[#4178F3]' : 'border-[#333946] hover:border-[#4B5563]'}`}>
                      <div className={`w-full h-7 ${BASEMAPS[id].swatch} rounded-md border border-[#333946] mb-1.5`} />
                      <span className={`text-[10px] font-bold ${mapStyle === id ? 'text-[#4178F3]' : 'text-[#8B94A5]'}`}>{BASEMAPS[id].name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 p-4 overflow-y-auto ops-scroll pr-2 rounded-b-xl">
                <LayerToggle label="เรดาร์คอมโพสิต" checked={showRadar && !radarUnavailable} onChange={(e: any) => setShowRadar(e.target.checked)} badge={radarLayerBadge} badgeTone={radarLayerBadgeTone} disabled={radarUnavailable} />
                <div className="pl-7 pr-1 pb-3 pt-1.5 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[#8B94A5] w-[48px] shrink-0">ความทึบ</span>
                    <input type="range" min="0.2" max="1" step="0.05" value={radarOpacity} onChange={(e) => setRadarOpacity(parseFloat(e.target.value))} className="ops-slider flex-1" />
                    <span className="text-[9.5px] font-mono text-[#4178F3] w-[26px] text-right">{Math.round(radarOpacity * 100)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[#8B94A5] w-[48px] shrink-0">ความคม</span>
                    <div className="flex bg-[#111319] rounded border border-[#333946] overflow-hidden flex-1">
                      {([{ k: 'bicubic', t: 'สูงสุด' }, { k: 'bilinear', t: 'สมดุล' }, { k: 'raw', t: 'ประหยัด' }] as const).map((o) => (
                        <button key={o.k} onClick={() => setRadarQuality(o.k)} disabled={isPlaying}
                          title={isPlaying ? 'หยุดแอนิเมชันก่อนเปลี่ยนความคม' : undefined}
                          className={`flex-1 py-1 text-[9.5px] font-bold transition-colors ${effectiveRadarQuality === o.k ? 'bg-[#4178F3]/20 text-[#4178F3]' : 'text-[#8B94A5] hover:bg-[#2D323B]'} ${isPlaying ? 'cursor-not-allowed opacity-70' : ''}`}>{o.t}</button>
                      ))}
                    </div>
                  </div>
                  {isPlaying && <p className="pl-[54px] text-[9px] text-[#8B94A5]">แอนิเมชันใช้โหมดประหยัดเพื่อให้ปุ่มและแผนที่ตอบสนอง</p>}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[#8B94A5] w-[48px] shrink-0">ความเข้ม</span>
                    <input type="range" min="0.6" max="1.8" step="0.05" value={radarGain} onChange={(e) => setRadarGain(parseFloat(e.target.value))} className="ops-slider flex-1" />
                    <span className="text-[9.5px] font-mono text-[#4178F3] w-[26px] text-right">{radarGain.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[#8B94A5] w-[48px] shrink-0">พาเลตต์</span>
                    <select value={colorScheme} onChange={(e) => setColorScheme(Number(e.target.value))}
                      className="flex-1 bg-[#111319] border border-[#333946] text-[#D1D5DB] text-[10px] rounded px-1.5 py-1 outline-none">
                      {SCHEMES.map((s) => <option key={s.v} value={s.v}>{s.t}</option>)}
                    </select>
                  </div>
                </div>

                <LayerToggle label="ฝนสะสมคาดการณ์ 3 ชม. (รายหมู่บ้าน)" checked={showRisk} onChange={(e: any) => setShowRisk(e.target.checked)} badge="FORECAST" />
                <LayerToggle label="สถานีตรวจวัดจริง (STN0583)" checked={showGaugeStation} onChange={(e: any) => setShowGaugeStation(e.target.checked)} badge={gaugeLayerBadge} badgeTone={gaugeSourceStatus.state === 'fresh' ? 'good' : gaugeSourceStatus.state === 'stale' ? 'warning' : 'danger'} />
                <LayerToggle label="ป้ายชื่อหมู่บ้าน" checked={showLabels} onChange={(e: any) => setShowLabels(e.target.checked)} />
                <div className="border-t border-[#333946] my-3" />
                <LayerToggle label="ขอบเขตตำบลบ่อหลวง" checked={showBoluang} onChange={(e: any) => setShowBoluang(e.target.checked)} />
                <LayerToggle label={`ขอบเขตหมู่บ้าน (${geoBlock?.features?.length || 0} โซน)`} checked={showBlock} onChange={(e: any) => setShowBlock(e.target.checked)} />
                <LayerToggle label="พื้นที่เสี่ยงดินถล่ม" checked={showLandslide} onChange={(e: any) => setShowLandslide(e.target.checked)} badge={landslideStatus === 'ready' ? 'พร้อมใช้' : landslideStatus === 'error' ? 'โหลดไม่สำเร็จ' : landslideStatus === 'loading' ? 'กำลังโหลด' : 'โหลดเมื่อเปิด'} />
                <LayerToggle label="พื้นที่น้ำท่วมซ้ำซาก" checked={false} onChange={() => {}} disabled badge="ไม่มีชุดข้อมูล" />
                <LayerToggle label="คำอธิบายสัญลักษณ์" checked={isLegendOpen} onChange={(e: any) => setIsLegendOpen(e.target.checked)} />
                <div className="mt-3 text-[10px] text-[#8B94A5] leading-relaxed bg-[#111319] border border-[#333946] rounded-lg p-2.5">
                  ดัชนีเสี่ยง = <b className="text-[#D1D5DB]">ฝนคาด 3 ชม. × ดินอิ่มน้ำ × ความลาดชัน</b>
                </div>
                <div className="mt-2 text-[11px] text-[#AEBBD0] leading-relaxed">
                  เรดาร์: RainViewer · พยากรณ์หลัก: Open-Meteo · ตรวจสอบไขว้: MET Norway · แผนที่ฐาน: Esri / OSM
                </div>
                <div className="mt-2 rounded-lg border border-cyan-200/15 bg-cyan-300/5 p-2.5 text-[11px] leading-relaxed text-[#C7D2E5]">
                  เรดาร์ใช้ดูฝนที่ตรวจพบและ nowcast เท่านั้น ยังไม่ถูกนำไปคำนวณดัชนีเสี่ยงอัตโนมัติ
                </div>
              </div>
            </div>
          </div>
        ) : (
          <button onClick={() => setIsLayerMenuOpen(true)} aria-label="เปิดแผงจัดการชั้นข้อมูล" className="absolute top-[80px] left-3 z-[1000] hidden rounded-lg border border-[#3B4651] bg-[#1F252B] p-2.5 text-[#E5E7EB] hover:bg-[#2B333B] md:block">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" /></svg>
          </button>
        )}

        {/* ══ RANKING PANEL ══ */}
        {isTablePanelOpen && !selectedVillage ? (
          <div className="absolute top-[80px] right-3 z-[900] w-[414px] ops-panel flex-col hidden xl:flex overflow-hidden">
            <div role="tablist" aria-label="มุมมองการวิเคราะห์" className="flex border-b border-[#333946] bg-[#111319]">
              <button role="tab" aria-selected={scope === 'village'} onClick={() => setScope('village')} className={`px-4 py-3 text-[12px] font-bold ${scope === 'village' ? 'text-[#65B8FF] border-b-2 border-[#65B8FF] bg-[#1A1D24]' : 'text-[#8B94A5] hover:text-[#E5E7EB]'}`}>เรดาร์รายหมู่บ้าน</button>
              <button role="tab" aria-selected={scope === 'station'} onClick={() => setScope('station')} className={`px-4 py-3 text-[12px] font-bold ${scope === 'station' ? 'text-[#65B8FF] border-b-2 border-[#65B8FF] bg-[#1A1D24]' : 'text-[#8B94A5] hover:text-[#E5E7EB]'}`}>สถานีจริง</button>
              <button role="tab" aria-selected={scope === 'tambon'} onClick={() => setScope('tambon')} className={`px-4 py-3 text-[12px] font-bold ${scope === 'tambon' ? 'text-[#65B8FF] border-b-2 border-[#65B8FF] bg-[#1A1D24]' : 'text-[#8B94A5] hover:text-[#E5E7EB]'}`}>ภาพรวม</button>
              <button onClick={() => setIsTablePanelOpen(false)} aria-label="ปิดแผงวิเคราะห์" className="ml-auto px-4 text-[#8B94A5] hover:text-[#EF4444]">
                <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z" /></svg>
              </button>
            </div>
            <div className="p-5">
              {scope === 'village' ? (
                <>
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[13.5px] font-bold text-[#E5E7EB]">ภาพรวมฝน 3 ชั่วโมงข้างหน้า</h3>
                      <p className="mt-0.5 text-[10.5px] text-[#8B94A5]">สรุปเพื่อการเฝ้าระวัง · คลิกหมู่บ้านเพื่อซูม</p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] font-extrabold ${
                      operationalSummary.agreement === 'high' ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200' :
                        operationalSummary.agreement === 'medium' ? 'border-amber-300/30 bg-amber-300/10 text-amber-100' :
                          operationalSummary.agreement === 'low' ? 'border-orange-300/35 bg-orange-300/10 text-orange-100' :
                            'border-white/15 bg-white/5 text-[#AEBBD0]'
                    }`}>
                      {!metComparisonFresh ? 'ระงับการเทียบ · ข้อมูลเก่าหรือไม่พร้อม' : operationalSummary.agreement === 'high' ? 'โมเดลสอดคล้องสูง' :
                        operationalSummary.agreement === 'medium' ? 'โมเดลสอดคล้องปานกลาง' :
                          operationalSummary.agreement === 'low' ? 'โมเดลต่างกัน · ตรวจสอบเพิ่ม' : 'กำลังรอผลเทียบโมเดล'}
                    </span>
                  </div>
                  <div className="mb-3 grid grid-cols-3 gap-2 border-b border-[#333946] pb-3">
                    <button
                      type="button"
                      onClick={() => operationalSummary.topVillage && flyToVillage(operationalSummary.topVillage)}
                      disabled={!operationalSummary.topVillage}
                      className="rounded-lg border border-white/10 bg-white/[.04] p-2 text-left hover:bg-white/[.08] disabled:cursor-default"
                    >
                      <span className="block text-[9px] text-[#8B94A5]">ฝนสูงสุด</span>
                      <span className="mt-0.5 block truncate text-[11px] font-bold text-white">{operationalSummary.topVillage?.name ?? '—'}</span>
                      <span className="block font-mono text-[14px] font-black text-cyan-200">{fmtNumber(operationalSummary.topVillage?.rain3h)} มม.</span>
                    </button>
                    <div className="rounded-lg border border-white/10 bg-white/[.04] p-2">
                      <span className="block text-[9px] text-[#8B94A5]">ช่วงพีค</span>
                      <span className="mt-1 block font-mono text-[14px] font-black text-white">{operationalSummary.topVillage?.peak ?? '—'}</span>
                      <span className="block text-[9px] text-[#8B94A5]">เวลาไทย</span>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[.04] p-2">
                      <span className="block text-[9px] text-[#8B94A5]">เทียบโมเดลแล้ว</span>
                      <span className={`mt-1 block font-mono text-[14px] font-black ${metComparisonFresh ? 'text-white' : 'text-amber-200'}`}>{metComparisonFresh ? `${operationalSummary.comparedVillageCount}/${geoBlock?.features?.length ?? 13}` : 'ระงับ'}</span>
                      <span className="block text-[9px] text-[#8B94A5]">{metComparisonFresh ? 'หมู่บ้าน' : 'MET Norway เก่าหรือไม่พร้อม'}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-3 pb-3 border-b border-[#333946]">
                    {LEVELS.map((l) => (
                      <span key={l.key} className="flex items-center text-[9.5px] text-[#8B94A5] px-1.5 py-0.5 rounded bg-[#111319] border border-[#333946]">
                        <span className="w-2 h-2 rounded-full mr-1" style={{ background: l.color }} />{l.name}
                      </span>
                    ))}
                  </div>
                  <RankTable />
                </>
              ) : scope === 'station' ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[14px] font-bold text-[#E5E7EB]">สถานีตรวจวัดจริง บ้านนาฟ่อน</h3>
                      <p className="mt-1 text-[10.5px] text-[#8B94A5]">ThaiWater · STN0583 · ไม่ใช่ข้อมูลแบบจำลอง</p>
                      {gaugeStatus && (
                        <p className={`mt-1.5 text-[12px] font-extrabold ${gaugeSourceStatus.state === 'fresh' ? 'text-cyan-100' : 'text-amber-200'}`}>
                          ข้อมูล ณ {fmtDate(new Date(gaugeStatus.station.observedAt))} {fmtTime(new Date(gaugeStatus.station.observedAt))} น.
                          {gaugeSourceStatus.freshness?.ageMinutes != null && ` · ${Math.round(gaugeSourceStatus.freshness.ageMinutes)} นาทีที่แล้ว`}
                        </p>
                      )}
                    </div>
                    <span className={`rounded px-2 py-1 text-[9px] font-bold ${gaugeSourceStatus.state === 'fresh' ? 'bg-emerald-400/15 text-emerald-300' : gaugeSourceStatus.state === 'error' ? 'bg-red-400/15 text-red-300' : 'bg-amber-400/15 text-amber-200'}`}>{gaugeLayerBadge}</span>
                  </div>
                  {gaugeStatus ? (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg border border-[#3B4651] bg-[#161B20] p-3 text-center">
                          <p className="text-[10.5px] text-[#8B94A5]">ฝนตรวจวัด 1 ชม.</p>
                          <p className="mt-1 font-mono text-[24px] font-black text-cyan-200">{fmtNumber(gaugeStatus.measurements.rain1hMm)} <span className="text-[11px] font-medium text-[#8B94A5]">มม.</span></p>
                        </div>
                        <div className="rounded-lg border border-[#3B4651] bg-[#161B20] p-3 text-center">
                          <p className="text-[10.5px] text-[#8B94A5]">ฝนตรวจวัด 24 ชม.</p>
                          <p className="mt-1 font-mono text-[24px] font-black text-cyan-200">{fmtNumber(gaugeStatus.measurements.rain24hMm)} <span className="text-[11px] font-medium text-[#8B94A5]">มม.</span></p>
                        </div>
                      </div>
                      <div className="space-y-1.5 rounded-lg border border-[#3B4651] bg-[#161B20] p-3 text-[11px] leading-relaxed text-[#AEBBD0]">
                        <p>เวลาอ่านค่า: <span className="text-white">{fmtDate(new Date(gaugeStatus.station.observedAt))} {fmtTime(new Date(gaugeStatus.station.observedAt))} น.</span></p>
                        <p>หน่วยงาน: <span className="text-white">{gaugeStatus.station.agencyName ?? 'ไม่ระบุ'}</span></p>
                        <p>ข้อมูลสะสม: <span className="text-white">{gaugeStatus.validation.observationCount.toLocaleString()} ระเบียน</span></p>
                        <p>พิกัด: <span className="font-mono text-white">{gaugeStatus.station.latitude.toFixed(5)}, {gaugeStatus.station.longitude.toFixed(5)}</span></p>
                      </div>
                      <div className="rounded-lg border border-amber-300/30 bg-amber-300/10 p-3 text-[11px] leading-relaxed text-amber-100">
                        กำลังสะสมข้อมูลจริง · เกณฑ์ความเสี่ยงยังไม่ validated และยังไม่ใช้ยกระดับ Alert อัตโนมัติ
                      </div>
                      <button onClick={() => mapRef.current?.flyTo([gaugeStatus.station.latitude, gaugeStatus.station.longitude], 15, { duration: 1.1 })}
                        className="w-full rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-[11px] font-bold text-cyan-100 hover:bg-cyan-300/15">
                        แสดงตำแหน่งสถานีบนแผนที่
                      </button>
                    </>
                  ) : (
                    <div className="rounded-lg border border-[#3B4651] bg-[#161B20] p-6 text-center text-[12px] text-[#AEBBD0]">
                      {gaugeSourceStatus.state === 'error' ? gaugeSourceStatus.error ?? 'อ่านข้อมูลสถานีไม่สำเร็จ' : 'กำลังโหลดข้อมูลสถานีตรวจวัดจริง...'}
                    </div>
                  )}
                </div>
              ) : tambonSummary ? (
                <div className="space-y-4">
                  <h3 className="text-[13.5px] font-bold text-[#E5E7EB]">ภาพรวม ต.บ่อหลวง (3 ชม. ล่วงหน้า)</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { l: 'ฝนเฉลี่ยถ่วงน้ำหนักพื้นที่', v: `${tambonSummary.areaWeightedRainMm.toFixed(1)} มม.`, c: '#4178F3' },
                      { l: 'ฝนสูงสุดรายหมู่บ้าน', v: `${tambonSummary.peak.toFixed(1)} มม.`, c: tambonSummary.level.color },
                      { l: 'สัดส่วนพื้นที่มีฝน', v: `${tambonSummary.rainyAreaPct}%`, c: '#22C55E' },
                      { l: 'หมู่บ้านเฝ้าระวัง+', v: `${alertVillages.length} แห่ง`, c: '#F97316' },
                    ].map((s) => (
                      <div key={s.l} className="bg-[#111319] border border-[#333946] rounded-xl p-3">
                        <p className="text-[10.5px] text-[#8B94A5] mb-1">{s.l}</p>
                        <p className="text-[20px] font-black font-mono" style={{ color: s.c }}>{s.v}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border p-3.5" style={{ borderColor: tambonSummary.level.color, background: `${tambonSummary.level.color}14` }}>
                    <p className="text-[12px] font-bold" style={{ color: tambonSummary.level.color }}>สถานะตำบล: {tambonSummary.level.name}</p>
                    <p className="text-[11px] text-[#D1D5DB] mt-1">เสี่ยงสูงสุด: <b>{tambonSummary.worst.name}</b> ({tambonSummary.worst.rain3h.toFixed(1)} มม.)</p>
                    <p className="text-[11px] text-[#8B94A5] mt-1.5">แนวปฏิบัติ: {tambonSummary.level.act}</p>
                  </div>
                  <div className="bg-[#111319] border border-[#333946] rounded-xl p-3 text-[11px] text-[#8B94A5]">
                    ดินอิ่มน้ำ (API) เฉลี่ย: <b className="text-[#D1D5DB] font-mono">{fmtNumber(
                      villageRisk.some((v) => v.api7 != null)
                        ? villageRisk.filter((v) => v.api7 != null).reduce((s, v) => s + v.api7, 0) / villageRisk.filter((v) => v.api7 != null).length
                        : null,
                      0,
                    )} มม.</b>
                    {' '}(×{fmtNumber(
                      villageRisk.some((v) => v.soilFactor != null)
                        ? villageRisk.filter((v) => v.soilFactor != null).reduce((s, v) => s + v.soilFactor, 0) / villageRisk.filter((v) => v.soilFactor != null).length
                        : null,
                      2,
                    )})
                  </div>
                </div>
              ) : <div className="py-10 text-center text-[#8B94A5] text-[12px] animate-pulse">กำลังคำนวณ...</div>}
            </div>
          </div>
        ) : !selectedVillage ? (
          <button onClick={() => setIsTablePanelOpen(true)} aria-label="เปิดแผงอันดับหมู่บ้านเสี่ยง" className="absolute top-[80px] right-3 z-[900] px-4 py-2.5 bg-[#1F252B] border border-[#3B4651] rounded-lg text-[12px] font-bold text-[#E5E7EB] hidden xl:block hover:bg-[#2B333B]">
            อันดับหมู่บ้านเสี่ยง
          </button>
        ) : null}

        {/* ══ VILLAGE DETAIL ══ */}
        {selectedVillage && (
          <section role="dialog" aria-modal="true" aria-label={`รายละเอียด${selectedVillage.name}`} className="absolute inset-x-2 top-[76px] bottom-[84px] z-[1500] md:inset-x-auto md:bottom-auto md:top-[80px] md:right-3 w-auto md:w-[402px] max-h-[calc(100dvh-168px)] md:max-h-[calc(100dvh-96px)] min-h-0 flex flex-col overflow-hidden ops-panel animate-fade-in" style={{ borderColor: `${selectedVillage.level.color}66` }}>
            <div className="px-5 py-4 border-b border-[#333946] flex justify-between items-center bg-[#232732] rounded-t-xl shrink-0">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-9 h-9 rounded-full flex items-center justify-center border text-[13px] font-black shrink-0"
                  style={{ background: `${selectedVillage.level.color}22`, borderColor: `${selectedVillage.level.color}88`, color: selectedVillage.level.color }}>{selectedVillage.moo}</div>
                <div className="min-w-0">
                  <h3 className="text-[16px] font-bold text-[#E5E7EB] truncate">{selectedVillage.name}</h3>
                  <p className="text-[12px] mt-0.5" style={{ color: selectedVillage.level.color }}>ระดับ{selectedVillage.level.name}</p>
                </div>
              </div>
              <button ref={detailCloseRef} type="button" aria-label="ปิดรายละเอียดหมู่บ้าน" onClick={() => setSelectedVillage(null)} className="text-[#AEBBD0] hover:text-[#EF4444] p-1.5 rounded-lg border border-[#333946] shrink-0">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-4 min-h-0 overflow-y-auto overscroll-contain ops-scroll">
              {!forecastDisplayFresh && (
                <p role="status" className="rounded-lg border border-[#F97316]/50 bg-[#F97316]/10 p-3 text-[12px] text-[#FDBA74]">
                  ข้อมูลพยากรณ์หลัก{forecastStatus.state === 'error' ? 'โหลดไม่สำเร็จ' : 'ไม่สดใหม่'} · ค่าที่แสดงอาจเป็นข้อมูลรอบก่อน โปรดรีเฟรชและตรวจสอบเวลาก่อนตัดสินใจ
                </p>
              )}
              <div className="rounded-xl border border-cyan-200/25 bg-cyan-300/[.07] p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-bold text-cyan-100">ข้อมูลตรวจวัดจริง · บ้านนาฟ่อน</p>
                    <p className="mt-0.5 text-[11px] text-[#AEBBD0]">ThaiWater · {gaugeStatus?.station.code ?? 'STN0583'} · ไม่ใช่ข้อมูลแบบจำลอง</p>
                  </div>
                  <span className="rounded-md border border-amber-200/30 bg-amber-300/10 px-2 py-1 text-[10px] font-bold text-amber-100">กำลังสะสมข้อมูล</span>
                </div>
                {gaugeSourceStatus.state === 'loading' ? (
                  <p role="status" className="mt-3 text-[12px] text-[#AEBBD0] animate-pulse">กำลังโหลดค่าจากสถานีจริง...</p>
                ) : gaugeStatus ? (
                  <>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-white/10 bg-[#07111f]/70 p-2.5 text-center">
                        <p className="text-[11px] text-[#AEBBD0]">ฝนตรวจวัด 1 ชม.</p>
                        <p className="mt-0.5 text-[17px] font-black font-mono text-white">{fmtNumber(gaugeStatus.measurements.rain1hMm)} <span className="text-[11px] font-medium text-[#AEBBD0]">มม.</span></p>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#07111f]/70 p-2.5 text-center">
                        <p className="text-[11px] text-[#AEBBD0]">ฝนตรวจวัด 24 ชม.</p>
                        <p className="mt-0.5 text-[17px] font-black font-mono text-white">{fmtNumber(gaugeStatus.measurements.rain24hMm)} <span className="text-[11px] font-medium text-[#AEBBD0]">มม.</span></p>
                      </div>
                    </div>
                    <div className="mt-2.5 space-y-1 text-[11px] leading-relaxed text-[#AEBBD0]">
                      <p>เวลาอ่านค่า: <span className="text-[#E5E7EB]">{fmtDate(new Date(gaugeStatus.station.observedAt))} {fmtTime(new Date(gaugeStatus.station.observedAt))} น.</span> · สถานะ {gaugeStatus.station.qualityFlag === 'provisional' ? 'ข้อมูลจริงเบื้องต้น' : 'ข้อมูลล่าช้า ต้องตรวจสอบ'}</p>
                      <p>หน่วยงาน: <span className="text-[#E5E7EB]">{gaugeStatus.station.agencyName ?? 'ไม่ระบุ'}</span> · สะสมแล้ว {gaugeStatus.validation.observationCount} ระเบียน</p>
                      <p className="text-amber-100">{selectedVillage.name.includes('นาฟ่อน') ? 'สถานีตั้งอยู่ในพื้นที่บ้านนาฟ่อน' : 'สถานีอยู่บ้านนาฟ่อน ไม่ใช่ค่าตรวจวัด ณ หมู่บ้านที่เลือก'} และยังไม่ใช้ยกระดับ Alert อัตโนมัติ</p>
                    </div>
                  </>
                ) : (
                  <p role="alert" className="mt-3 text-[12px] text-orange-200">ยังอ่านข้อมูลสถานีจริงไม่ได้ · {gaugeSourceStatus.error ?? 'ไม่ทราบสาเหตุ'}</p>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {[{ l: 'แบบจำลอง 1 ชม.', v: selectedVillage.rain1h }, { l: 'แบบจำลอง 3 ชม.', v: selectedVillage.rain3h }, { l: 'แบบจำลองย้อนหลัง 24 ชม.', v: selectedVillage.rain24h }].map((s) => (
                  <div key={s.l} className="bg-[#111319] border border-[#333946] rounded-xl p-2.5 text-center">
                    <p className="text-[11px] text-[#AEBBD0]">{s.l}</p>
                    <p className="text-[16px] font-black font-mono text-[#E5E7EB] mt-0.5">{fmtNumber(s.v)}</p>
                    <p className="text-[11px] text-[#AEBBD0]">มม.</p>
                  </div>
                ))}
              </div>
              <div>
                <p className="text-[13px] font-bold text-[#AEBBD0] mb-2">พยากรณ์รายชั่วโมง</p>
                <div className="grid grid-cols-3 gap-2.5">
                  {selectedVillage.hours.map((h: any, i: number) => {
                    const r = getRainText(h.rain ?? 0);
                    return (
                      <div key={i} className="bg-[#232732] border border-[#333946] rounded-xl p-2.5 text-center">
                        <span className="text-[11px] text-[#AEBBD0] font-bold">+{i + 1} ชม.</span>
                        <div className="text-[18px] my-0.5">{r.icon}</div>
                        <div className="text-[12px] tabular-nums text-[#E5E7EB]">{fmtTime(h.time)}</div>
                        <div className={`text-[12px] font-bold mt-0.5 ${r.color}`}>{fmtNumber(h.rain)} มม.</div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="rounded-xl border border-[#333946] bg-[#171A21]/80 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[14px] font-bold text-[#E5E7EB]">แนวโน้ม D+7 ถึง D+9</p>
                    <p className="mt-0.5 text-[11px] text-[#AEBBD0]">ใช้วางแผนและติดตามเท่านั้น · ไม่ใช้ยกระดับ Alert อัตโนมัติ</p>
                  </div>
                  <span className="rounded-md border border-[#FACC15]/40 bg-[#FACC15]/10 px-2 py-1 text-[11px] font-bold text-[#FACC15]">ความเชื่อมั่นต่ำ</span>
                </div>
                {selectedVillage.longRangeOutlook?.length ? (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {selectedVillage.longRangeOutlook.map((day: any) => {
                      const signalLabel = day.signal === 'prepare' ? 'เตรียมพร้อม' : day.signal === 'monitor' ? 'ติดตาม' : day.signal === 'low' ? 'แนวโน้มต่ำ' : 'ข้อมูลไม่พอ';
                      const signalClass = day.signal === 'prepare' ? 'text-[#F97316]' : day.signal === 'monitor' ? 'text-[#FACC15]' : day.signal === 'low' ? 'text-[#22C55E]' : 'text-[#94A3B8]';
                      return (
                        <div key={day.date} className="rounded-lg border border-[#333946] bg-[#232732] p-2 text-center">
                          <p className="text-[11px] font-bold text-[#AEBBD0]">D+{day.leadDay}</p>
                          <p className="mt-0.5 text-[11px] text-[#D1D5DB]">{new Date(`${day.date}T12:00:00+07:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}</p>
                          <p className="mt-1 text-[13px] font-bold text-[#E5E7EB]">{fmtNumber(day.consensusRainMm)} มม.</p>
                          <p className="text-[11px] text-[#AEBBD0]">โอกาส {fmtNumber(day.precipitationProbabilityPct, 0)}%</p>
                          <p className={`mt-1 text-[11px] font-bold ${signalClass}`}>● {signalLabel}</p>
                        </div>
                      );
                    })}
                  </div>
                ) : <p className="mt-3 text-[12px] text-[#AEBBD0]">ยังไม่มีข้อมูลระยะไกลที่ผ่านการตรวจสอบ</p>}
                <p className="mt-2 text-[11px] leading-relaxed text-[#AEBBD0]">แนวโน้มใช้ Open-Meteo และเทียบ MET Norway เฉพาะเมื่อข้อมูลยังใหม่ หากแหล่งใดเก่าจะไม่ใช้เปรียบเทียบ ไม่ใช่ค่าความน่าจะเป็นของภัยพิบัติ</p>
              </div>
              <div className="rounded-xl border p-3" style={{ borderColor: selectedVillage.level.color, background: `${selectedVillage.level.color}12` }}>
                <p className="text-[14px] font-bold" style={{ color: selectedVillage.level.color }}>ข้อเสนอประกอบการตรวจสอบ</p>
                <p className="text-[12px] text-[#D1D5DB] mt-1">{selectedVillage.level.act}</p>
              </div>
              <div className="text-[12px] text-[#AEBBD0] grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-x-2 gap-y-2 border-t border-[#333946] pt-3">
                <span>จุดตัวอย่าง</span><span className="text-right text-[#D1D5DB]">{selectedVillage.sampleCount} จุด ({Math.round(selectedVillage.sampleCoverage * 100)}%)</span>
                <span>ฝน 3 ชม. mean</span><span className="text-right text-[#D1D5DB]">{fmtNumber(selectedVillage.rain3hMean)} มม.</span>
                <span>ฝน 3 ชม. max</span><span className="text-right text-[#D1D5DB]">{fmtNumber(selectedVillage.rain3hMax)} มม.</span>
                <span>ค่าที่ใช้ประเมิน</span><span className="text-right text-[#D1D5DB]">{fmtNumber(selectedVillage.rain3hMax)} มม. (ค่าสูงสุดจากจุดตัวอย่าง)</span>
                <span>p90 วินิจฉัย</span><span className="text-right text-[#D1D5DB]">{fmtNumber(selectedVillage.rain3hP90)} มม.</span>
                <span>Open-Meteo จุดเทียบ 3 ชม.</span><span className="text-right text-[#D1D5DB]">{!metComparisonFresh || selectedVillage.forecastComparison?.agreement === 'unavailable' ? '— (ข้อมูลไม่พร้อมเทียบ)' : `${fmtNumber(selectedVillage.forecastComparison?.primaryRain3h)} มม. (จุดตัวแทน)`}</span>
                <span>MET Norway 3 ชม.</span><span className="text-right text-[#D1D5DB]">{!metComparisonFresh || selectedVillage.forecastComparison?.agreement === 'unavailable' ? '— (ข้อมูลไม่พร้อมเทียบ)' : `${fmtNumber(selectedVillage.forecastComparison?.referenceRain3h)} มม. (ตรวจสอบไขว้)`}</span>
                <span>เทียบแบบจำลอง (จุดเดียวกัน)</span><span className={`text-right font-bold ${metComparisonFresh && selectedVillage.forecastComparison?.agreement === 'low' ? 'text-[#F97316]' : 'text-[#D1D5DB]'}`}>
                  {metComparisonFresh ? agreementText(selectedVillage.forecastComparison?.agreement) : 'ระงับการเทียบ · ข้อมูลเก่าหรือไม่พร้อม'}{metComparisonFresh && selectedVillage.forecastComparison?.differenceMm != null ? ` · ต่าง ${fmtNumber(selectedVillage.forecastComparison.differenceMm)} มม. (${fmtNumber((selectedVillage.forecastComparison.relativeDifference ?? 0) * 100, 0)}%)` : ''}
                </span>
                <span>โอกาสฝนสูงสุด</span><span className="text-right text-[#D1D5DB]">{fmtNumber(selectedVillage.maxProb, 0)}%</span>
                <span>ดินอิ่มน้ำ (API)</span><span className="text-right text-[#D1D5DB]">{fmtNumber(selectedVillage.api7, 0)} มม. (×{fmtNumber(selectedVillage.soilFactor, 2)})</span>
                <span>ตัวคูณภูมิประเทศ</span><span className="text-right text-[#D1D5DB]">×{fmtNumber(selectedVillage.terrainFactor, 2)}</span>
                <span>ดัชนีเสี่ยงรวม</span><span className="text-right text-[#D1D5DB]">{fmtNumber(selectedVillage.riskIndex)}</span>
                <span>ความเชื่อมั่น</span><span className="text-right text-[#D1D5DB]">{selectedVillage.confidence === 'low' ? 'ต่ำ' : selectedVillage.confidence === 'medium' ? 'ปานกลาง' : 'สูง'}</span>
                <span>เวลาข้อมูล</span><span className="text-right text-[#D1D5DB]">{fmtTime(riskUpdatedAt)} น.</span>
                <span>แหล่งข้อมูล</span><span className="text-right text-[#D1D5DB]">Open-Meteo (ประเมิน) · MET Norway ({metComparisonFresh ? 'เทียบ' : 'ไม่พร้อมเทียบ'})</span>
                <span>สถานะ Alert</span><span className="text-right text-[#D1D5DB]">{selectedVillage.alertState.current.toUpperCase()} · {selectedVillage.alertState.notificationStatus === 'awaiting_human_approval' ? 'รออนุมัติ' : 'ยังไม่ส่ง'}</span>
                {selectedVillage.households > 0 && (<><span>ครัวเรือน</span><span className="text-right text-[#D1D5DB]">{selectedVillage.households}</span></>)}
                <span>พิกัด</span><span className="text-right text-[#D1D5DB]">{selectedVillage.centroid[1].toFixed(4)}, {selectedVillage.centroid[0].toFixed(4)}</span>
              </div>
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${selectedVillage.centroid[1]},${selectedVillage.centroid[0]}`} target="_blank" rel="noreferrer"
                className="block w-full text-center py-2.5 rounded-xl bg-[#4178F3]/15 border border-[#4178F3]/40 text-[#4178F3] text-[12px] font-bold hover:bg-[#4178F3]/25">นำทางไปยังหมู่บ้าน</a>
            </div>
          </section>
        )}

        {(isLocatingPosition || locationError) && (
          <div
            role={locationError ? 'alert' : 'status'}
            className={`liquid-bar absolute bottom-[294px] right-[64px] z-[1350] flex max-w-[280px] items-center gap-2 rounded-xl px-3 py-2 text-[11px] font-semibold shadow-xl md:bottom-[146px] ${locationError ? 'border-orange-400/50 text-orange-100' : 'border-cyan-300/40 text-cyan-50'}`}
          >
            {isLocatingPosition ? (
              <svg aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin text-cyan-300" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" />
                <path className="opacity-90" fill="currentColor" d="M21 12a9 9 0 00-9-9v3a6 6 0 016 6h3z" />
              </svg>
            ) : (
              <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-orange-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v3.5m0 3.5h.01M10.3 4.4 2.7 18a1.5 1.5 0 001.3 2.25h16a1.5 1.5 0 001.3-2.25L13.7 4.4a1.95 1.95 0 00-3.4 0z" />
              </svg>
            )}
            <span>{isLocatingPosition ? 'กำลังค้นหาตำแหน่งปัจจุบัน…' : locationError}</span>
            {locationError && (
              <button onClick={() => setLocationError(null)} aria-label="ปิดข้อความแจ้งเตือน" className="ml-1 rounded p-0.5 text-orange-200 hover:bg-white/10 hover:text-white">
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="m6 6 12 12M18 6 6 18" /></svg>
              </button>
            )}
          </div>
        )}

        {/* ══ POINT FORECAST ══ */}
        {clickedLocation && !selectedVillage && (
          <div className="absolute top-[112px] right-3 md:right-5 xl:right-[442px] z-[1040] w-[calc(100%-1.5rem)] max-w-[326px] ops-panel animate-fade-in">
            <div className="px-5 py-4 border-b border-[#333946] flex justify-between items-center bg-[#232732] rounded-t-xl">
              <div>
                <h3 className="text-[13px] font-bold text-[#E5E7EB]">{clickedLocation.isCurrentPosition ? 'ตำแหน่งปัจจุบัน' : 'พิกัดที่เลือก'}</h3>
                <p className="text-[10px] text-[#4178F3] font-mono mt-0.5">{clickedLocation.lat.toFixed(5)}, {clickedLocation.lng.toFixed(5)}</p>
              </div>
              <div className="flex items-center gap-1.5">
                {!clickedLocation.isCurrentPosition && (
                  <button onClick={copySelectedPointLink} aria-label="คัดลอกลิงก์พิกัดนี้" title="คัดลอกลิงก์พิกัดนี้" className="rounded-lg border border-[#333946] px-2 py-1.5 text-[9px] font-bold text-cyan-200 hover:bg-cyan-300/10">
                    {isPointLinkCopied ? 'คัดลอกแล้ว' : 'แชร์พิกัด'}
                  </button>
                )}
                <button onClick={clearSelectedPoint} aria-label="ปิดรายละเอียดพิกัด" className="text-[#8B94A5] hover:text-[#EF4444] p-1.5 rounded-lg border border-[#333946]">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>
            <div className="p-5">
              {isFetchingForecast ? (
                <p className="text-[12px] text-[#8B94A5] text-center py-8 animate-pulse">กำลังดึงข้อมูลพยากรณ์...</p>
              ) : forecastData?.error ? (
                <div className="rounded-xl border border-[#F97316]/50 bg-[#F97316]/10 p-3 text-[11px] text-[#FDBA74]">
                  {forecastData.error}
                </div>
              ) : forecastData ? (
                <div className="space-y-3">
                  <div className={`rounded-xl border p-3 ${
                    forecastData.comparison?.agreement === 'high' ? 'border-emerald-300/30 bg-emerald-300/10' :
                      forecastData.comparison?.agreement === 'medium' ? 'border-amber-300/30 bg-amber-300/10' :
                        forecastData.comparison?.agreement === 'low' ? 'border-orange-300/35 bg-orange-300/10' :
                          'border-white/10 bg-white/[.04]'
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-extrabold text-white">ความเชื่อมั่นจาก 2 แบบจำลอง</p>
                      <span className="text-[10px] font-bold text-[#D1D5DB]">{agreementText(forecastData.comparison?.agreement)}</span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-black/15 p-2">
                        <p className="text-[9px] text-[#AEBBD0]">Open‑Meteo · 3 ชม.</p>
                        <p className="font-mono text-[16px] font-black text-cyan-100">{fmtNumber(forecastData.primaryRain3h)} มม.</p>
                      </div>
                      <div className="rounded-lg bg-black/15 p-2">
                        <p className="text-[9px] text-[#AEBBD0]">MET Norway · 3 ชม.</p>
                        <p className="font-mono text-[16px] font-black text-cyan-100">{fmtNumber(forecastData.referenceRain3h)} มม.</p>
                      </div>
                    </div>
                    <p className="mt-2 text-[9.5px] leading-relaxed text-[#AEBBD0]">
                      {forecastData.referenceError ?? (forecastData.comparison?.differenceMm != null
                        ? `ค่าต่าง ${fmtNumber(forecastData.comparison.differenceMm)} มม. · ใช้ดูความไม่แน่นอน ไม่ใช่การรับรองผล`
                        : 'ข้อมูลยังไม่พอเปรียบเทียบ')}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {forecastData.hours.map((h: any, i: number) => {
                      const r = getRainText(h.rain);
                      return (
                        <div key={i} className="bg-[#232732] border border-[#333946] rounded-xl p-2.5 text-center">
                          <span className="text-[9px] text-[#8B94A5] font-bold">+{i + 1} ชม.</span>
                          <div className="text-[18px] my-0.5">{r.icon}</div>
                          <div className="text-[9.5px] font-mono text-[#8B94A5]">{fmtTime(h.time)}</div>
                          <div className={`text-[10px] font-bold ${r.color}`}>{fmtNumber(h.rain)} มม.</div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-[9.5px] leading-relaxed text-[#8B94A5]">Radar = ฝนที่ตรวจพบ · Forecast = แบบจำลองล่วงหน้า ทั้งสองส่วนไม่ใช่ข้อมูลชนิดเดียวกัน</p>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* ══ MAP TOOLS ══ */}
        <div className="absolute bottom-[160px] md:bottom-5 right-3 z-[900] flex flex-col space-y-2">
          <div className="bg-[#1A1D24]/90 backdrop-blur-md border border-[#333946] rounded-xl flex flex-col overflow-hidden">
            <button
              onClick={locateCurrentPosition}
              aria-label={isLocatingPosition ? 'กำลังค้นหาตำแหน่งปัจจุบัน' : 'ไปยังตำแหน่งปัจจุบัน'}
              aria-busy={isLocatingPosition}
              aria-keyshortcuts="C"
              title="ไปยังตำแหน่งปัจจุบัน (C)"
              disabled={isLocatingPosition}
              className={`w-11 h-11 flex items-center justify-center border-b border-[#333946] hover:text-white hover:bg-[#2D323B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300 disabled:cursor-wait ${isLocatingPosition ? 'bg-[#4178F3]/25 text-[#7DD3FC]' : 'text-[#8B94A5]'}`}
            >
              <svg className={`h-[21px] w-[21px] ${isLocatingPosition ? 'animate-pulse' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="m20.1 3.9-7.3 16.2a.9.9 0 0 1-1.7-.08l-1.65-5.47-5.47-1.65a.9.9 0 0 1-.08-1.7l16.2-7.3Z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="m10 14 3.4-3.4" />
              </svg>
            </button>
            <button onClick={fitOperationalBoundary} aria-label="แสดงขอบเขตตำบลทั้งหมด" aria-keyshortcuts="Home" title="แสดงขอบเขตตำบลทั้งหมด (Home)" className="w-11 h-11 flex items-center justify-center text-[#8B94A5] hover:text-white hover:bg-[#2D323B] border-b border-[#333946] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
            </button>
            <button onClick={() => mapRef.current?.zoomIn()} aria-label="ขยายแผนที่" aria-keyshortcuts="+" title="ขยายแผนที่ (+)" className="w-11 h-11 flex items-center justify-center text-[#8B94A5] hover:text-white hover:bg-[#2D323B] border-b border-[#333946] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v12m-6-6h12" /></svg>
            </button>
            <button onClick={() => mapRef.current?.zoomOut()} aria-label="ย่อแผนที่" aria-keyshortcuts="-" title="ย่อแผนที่ (-)" className="w-11 h-11 flex items-center justify-center text-[#8B94A5] hover:text-white hover:bg-[#2D323B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" /></svg>
            </button>
          </div>
        </div>

        {/* ══ LEGEND ══ */}
        {isLegendOpen && (
          <div className="absolute bottom-4 left-3 z-[900] ops-panel px-3 py-3 w-[196px] hidden lg:block">
            <h3 className="text-[11.5px] font-bold text-[#E5E7EB] mb-2">ระดับความรุนแรงฝน</h3>
            <div className="space-y-1">
              {RAIN_BANDS.map((b) => (
                <div key={b.label} className="flex items-center text-[9.5px]">
                  <span className="w-4 h-[10px] rounded-sm shrink-0" style={{ background: b.c }} />
                  <span className="flex-1 text-[#D1D5DB] pl-1.5">{b.label}</span>
                  <span className="text-[#8B94A5] font-mono">{b.dbz} dBZ</span>
                </div>
              ))}
            </div>
            <p className="mt-2 pt-2 border-t border-[#333946] text-[8.5px] text-[#8B94A5] leading-relaxed">
              ค่าอ้างอิงสมการ Z–R (Marshall–Palmer)<br />สีบนแผนที่ใช้พาเลตต์ RainViewer #{colorScheme}
            </p>
            {showLandslide && (
              <div className="mt-2 border-t border-[#333946] pt-2 text-[10px] text-[#AEBBD0]">
                <p className="mb-1 font-bold text-[#E5E7EB]">ความไวต่อดินถล่ม</p>
                <p><span className="mr-1 text-[#EF4444]">■</span>สูง (class 1)</p>
                <p><span className="mr-1 text-[#F59E0B]">■</span>ปานกลาง (class 2)</p>
              </div>
            )}
            <div className="mt-2 pt-2 border-t border-[#333946] space-y-1">
              {LEVELS.map((l) => (
                <div key={l.key} className="flex items-center text-[9px]">
                  <span className="w-3 h-2.5 rounded-sm mr-1.5" style={{ background: l.color }} />
                  <span className="text-[#8B94A5] flex-1">ดัชนีเสี่ยง · {l.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══ TIMELINE PLAYER ══ */}
        <div className="absolute bottom-[92px] md:bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-[680px] z-[1000]">
          <div className="ops-panel overflow-hidden">
            <div className="px-5 py-2.5 border-b border-[#333946] flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-bold text-[#E5E7EB] truncate">
                Radar {isNowcast ? '(Nowcasting)' : ''} — {fmtDate(activeFrame ? activeFrame.time * 1000 : null)} {fmtTime(activeFrame ? activeFrame.time * 1000 : null)} น.
              </span>
              {blockedNow ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F59E0B]/15 text-[#F59E0B] shrink-0">ชะลอโหลด (rate limit)</span>
              ) : (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${isNowcast ? 'bg-[#F59E0B]/15 text-[#F59E0B]' : 'bg-[#4178F3]/15 text-[#4178F3]'}`}>
                  {isNowcast ? `T+${frameOffset}` : frameOffset === 0 ? 'ปัจจุบัน (T+0)' : `ย้อนหลัง ${Math.abs(frameOffset)} นาที`}
                </span>
              )}
            </div>

            <div className="px-5 py-3 flex items-center gap-3">
              <button onClick={() => setIsPlaying(!isPlaying)} disabled={blockedNow || !radarData?.frames.length || radarUnavailable}
                aria-label={isPlaying ? 'หยุดแอนิเมชันเรดาร์' : 'เล่นแอนิเมชันเรดาร์'}
                className={`text-[#E5E7EB] hover:text-[#4178F3] bg-[#232732] p-1.5 rounded-full border border-[#333946] shrink-0 ${blockedNow ? 'opacity-40 cursor-not-allowed' : ''}`}>
                {isPlaying ? <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" /></svg> : <svg className="w-5 h-5 ml-0.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>}
              </button>
              <div className="flex-1 relative flex items-center h-8">
                <input type="range" min="0" max={(radarData?.frames?.length || 1) - 1} value={currentFrameIndex}
                  aria-label="เลือกเวลาเฟรมเรดาร์"
                  onChange={(e) => { setIsPlaying(false); setCurrentFrameIndex(parseInt(e.target.value)); }} className="w-full ops-slider z-10"
                  style={{ background: `linear-gradient(to right, #4178F3 0%, #4178F3 ${observedMarkerPosition}%, #F59E0B ${observedMarkerPosition}%, #F59E0B 100%)` }} />
                {radarData && <div className="absolute h-4 w-[2px] bg-[#F59E0B] z-0 rounded-full" style={{ left: `${observedMarkerPosition}%` }} />}
              </div>
              <button onClick={() => { setIsPlaying(false); setCurrentFrameIndex((radarData?.pastCount || 1) - 1); }}
                className="text-[10px] font-bold px-2.5 py-1.5 rounded border border-[#333946] text-[#4178F3] hover:bg-[#232732] shrink-0">T+0</button>
              <span className="text-[10px] font-mono text-[#8B94A5] shrink-0">{currentFrameIndex + 1}/{radarData?.frames?.length || 0}</span>
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}
                className="bg-[#111319] border border-[#333946] text-[#8B94A5] text-[10px] rounded px-1.5 py-1 outline-none shrink-0">
                <option value={1600}>0.5x</option><option value={1100}>1x</option><option value={900}>1.5x</option>
              </select>
            </div>

            <div className="px-5 pb-2.5 text-[10px] font-mono flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full ${isStale ? 'bg-[#EF4444]' : 'bg-[#22C55E] animate-pulse'}`} />
              <span className={isStale ? 'text-[#EF4444] font-bold' : 'text-[#8B94A5]'}>
                {isStale ? '⚠ ข้อมูลล้าสมัย · ' : 'ข้อมูลล่าสุด: '}
                {fmtTime(latestPast ? latestPast.time * 1000 : null)} น.
                {minutesAgo != null && ` (${minutesAgo} นาทีที่แล้ว)`}
              </span>
            </div>
            <div className="px-5 pb-3 flex flex-wrap gap-x-4 gap-y-1 text-[9px] text-[#8B94A5]">
              <span><span className="text-[#4178F3]">●</span> Radar observation</span>
              <span><span className="text-[#F59E0B]">●</span> RainViewer nowcast {radarData?.nowcastFrames.length ? '' : '(ขณะนี้ไม่มีข้อมูล)'}</span>
              <span><span className="text-[#22C55E]">◆</span> Open‑Meteo forecast 3 ชม. แยกจาก timeline เรดาร์</span>
            </div>
          </div>
        </div>

        {/* ══ MOBILE SHEET ══ */}
        <div className={`absolute bottom-0 left-0 right-0 z-[1200] transition-transform duration-300 md:hidden ${isSheetOpen ? 'translate-y-0' : 'translate-y-[calc(100%-72px)]'}`}>
          <div className="liquid-bar border-t border-white/15 rounded-t-[26px] shadow-[0_-18px_55px_rgba(0,0,0,.48)] max-h-[76vh] flex flex-col">
            <button type="button" aria-expanded={isSheetOpen} onClick={() => setIsSheetOpen(!isSheetOpen)} className="w-full py-3 px-5 cursor-pointer text-left">
              <div className="w-10 h-1 bg-[#4B5563] rounded-full mx-auto mb-2.5" />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0 animate-pulse" style={{ background: villageRisk[0]?.level.color || '#4178F3' }} />
                  <span className="text-[12.5px] font-bold text-[#E5E7EB] truncate">
                    {villageRisk.length ? `เสี่ยงสุด: ${villageRisk[0].name} ${fmtNumber(villageRisk[0].rain3h)} มม.` : 'กำลังประมวลผล...'}
                  </span>
                </div>
                <span className="text-[10px] text-[#8B94A5] shrink-0 ml-2">{isSheetOpen ? 'ปิด' : 'ดูทั้งหมด'}</span>
              </div>
            </button>
            <div className="px-4 pb-6 overflow-hidden">
              <div className="flex flex-wrap gap-1.5 mb-3">
                {LEVELS.map((l) => (
                  <span key={l.key} className="flex items-center text-[9px] text-[#8B94A5] px-1.5 py-0.5 rounded bg-[#111319] border border-[#333946]">
                    <span className="w-2 h-2 rounded-full mr-1" style={{ background: l.color }} />{l.name}
                  </span>
                ))}
              </div>
              <div className="flex gap-2 mb-3">
                <button onClick={() => setShowRisk(!showRisk)} className={`flex-1 py-2 rounded-lg text-[11px] font-bold border ${showRisk ? 'bg-[#4178F3]/15 border-[#4178F3]/40 text-[#4178F3]' : 'border-[#333946] text-[#8B94A5]'}`}>ชั้นเสี่ยง</button>
                <button onClick={() => setShowRadar(!showRadar)} className={`flex-1 py-2 rounded-lg text-[11px] font-bold border ${showRadar ? 'bg-[#4178F3]/15 border-[#4178F3]/40 text-[#4178F3]' : 'border-[#333946] text-[#8B94A5]'}`}>เรดาร์</button>
                <button onClick={() => setReloadToken((token) => token + 1)} className="flex-1 py-2 rounded-lg text-[11px] font-bold border border-[#333946] text-[#D1D5DB]">รีเฟรช</button>
              </div>
              <div className="flex gap-2 mb-3">
                <button onClick={() => setShowBlock(!showBlock)} className={`flex-1 py-2 rounded-lg text-[11px] font-bold border ${showBlock ? 'bg-[#4178F3]/15 border-[#4178F3]/40 text-[#4178F3]' : 'border-[#333946] text-[#8B94A5]'}`}>ขอบเขตหมู่บ้าน</button>
                <button onClick={() => setShowLabels(!showLabels)} className={`flex-1 py-2 rounded-lg text-[11px] font-bold border ${showLabels ? 'bg-[#4178F3]/15 border-[#4178F3]/40 text-[#4178F3]' : 'border-[#333946] text-[#8B94A5]'}`}>ป้ายหมู่บ้าน</button>
                <button onClick={() => setShowLandslide(!showLandslide)} className={`flex-1 py-2 rounded-lg text-[11px] font-bold border ${showLandslide ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]' : 'border-[#333946] text-[#8B94A5]'}`}>ดินถล่ม</button>
              </div>
              <button
                type="button"
                aria-pressed={showGaugeStation}
                onClick={() => setShowGaugeStation(!showGaugeStation)}
                className={`mb-3 w-full rounded-lg border py-2 text-[11px] font-bold ${showGaugeStation ? 'border-cyan-300/45 bg-cyan-300/10 text-cyan-100' : 'border-[#333946] text-[#8B94A5]'}`}
              >
                สถานีตรวจวัดจริง STN0583 · {showGaugeStation ? 'แสดงบนแผนที่' : 'ซ่อนจากแผนที่'}
              </button>
              <button
                type="button"
                onClick={openStatsModal}
                className="mb-3 w-full rounded-lg border border-[#3B4651] bg-[#161B20] py-2 text-[11px] font-bold text-[#DCE8F5] hover:bg-[#202830]"
              >
                ดูสถิติการใช้งานที่บันทึกจริง
              </button>
              <button
                type="button"
                onClick={exportRadarReport}
                className="mb-3 w-full rounded-lg border border-cyan-300/35 bg-cyan-300/10 py-2 text-[11px] font-bold text-cyan-100"
              >
                ส่งออกรายงานพร้อมเวลาและแหล่งข้อมูล
              </button>
              <RankTable height="h-[42vh]" />
            </div>
          </div>
        </div>
      </div>

      {/* ══ STATS MODAL ══ */}
      {isStatsModalOpen && (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-[#18212B]/55 p-3 backdrop-blur-sm" onClick={closeStatsModal}>
          <section role="dialog" aria-modal="true" aria-labelledby="stats-modal-title" className="max-h-[calc(100dvh-24px)] w-full max-w-[680px] overflow-y-auto rounded-[18px] border border-[#D8E1EB] bg-white shadow-2xl animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 md:px-6 py-4 flex justify-between items-center border-b border-[#E4EAF0] bg-white">
              <div>
                <h2 id="stats-modal-title" className="text-[17px] font-extrabold text-[#172B43]">สถิติการใช้งาน</h2>
                <p className="mt-0.5 text-[10px] text-[#718096]">อัปเดตล่าสุด {fmtTime(riskUpdatedAt)} น.</p>
              </div>
              <button ref={statsCloseRef} onClick={closeStatsModal} aria-label="ปิดสถิติการใช้งาน" className="text-gray-400 hover:text-white bg-gray-100 hover:bg-red-500 p-1.5 rounded-lg transition-all">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="bg-[#F7F9FC] p-5 md:p-6">
              <p className="mb-4 text-[11px] font-bold text-[#51677E]">ข้อมูลวันนี้และยอดสะสมจากระบบบันทึกจริง</p>
              {realStats.isLoading ? (
                <p role="status" className="py-12 text-center text-gray-500 text-[13px] font-bold animate-pulse">กำลังเชื่อมต่อฐานข้อมูล...</p>
              ) : realStats.error ? (
                <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-center">
                  <p className="text-[13px] font-extrabold text-amber-800">ไม่สามารถอ่านสถิติจริงได้ในขณะนี้</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-amber-700">ระบบจะไม่แสดงค่า 0 แทนข้อมูลที่โหลดไม่สำเร็จ</p>
                  <button onClick={() => { setIsStatsModalOpen(false); requestAnimationFrame(openStatsModal); }} className="mt-3 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100">ลองใหม่</button>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { l: 'ยอดเข้าชมวันนี้', v: realStats.todayVisits, u: 'ครั้ง', bg: 'bg-sky-50', bd: 'border-sky-200', tx: 'text-sky-700' },
                    { l: 'ผู้เข้าชมวันนี้', v: realStats.todayUniqueVisitors, u: 'คน', bg: 'bg-emerald-50', bd: 'border-emerald-200', tx: 'text-emerald-700' },
                    { l: 'ยอดเข้าชมสะสม', v: realStats.totalVisits, u: 'ครั้ง', bg: 'bg-purple-50', bd: 'border-purple-200', tx: 'text-purple-700' },
                    { l: 'ผู้เข้าชมสะสม', v: realStats.totalUniqueVisitors, u: 'คน', bg: 'bg-amber-50', bd: 'border-amber-200', tx: 'text-amber-700' },
                  ].map((s) => (
                    <div key={s.l} className={`${s.bg} border ${s.bd} rounded-xl p-3.5`}>
                      <p className={`text-[11px] ${s.tx} font-bold mb-1`}>{s.l}</p>
                      <p className="text-[24px] font-black text-[#172B43]">{s.v.toLocaleString()}</p>
                      <p className="text-[11px] text-gray-500 mt-1">{s.u}</p>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-4 rounded-xl border border-[#D8E1EB] bg-white p-4 text-[11px] leading-relaxed text-[#66788B]">
                ตัวเลขแสดงเฉพาะข้อมูลที่ระบบบันทึกจริง ไม่มีการประมาณจำนวนผู้ใช้หรือสร้างข้อมูลสถิติจำลอง
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
