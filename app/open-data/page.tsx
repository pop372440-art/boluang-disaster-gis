import type { Metadata } from 'next';
import Link from 'next/link';
import HotspotArchive from './_components/HotspotArchive';

export const metadata: Metadata = {
  title: 'Open Data Portal | Bo Luang Disaster GIS',
  description: 'บัญชีชุดข้อมูลสาธารณะ Metadata และ Data Dictionary ของเทศบาลตำบลบ่อหลวง',
};

type DatasetCardProps = {
  title: string;
  description: string;
  version: string;
  updated: string;
  frequency: string;
  owner: string;
  status: 'published' | 'context' | 'withheld';
  notice: string;
  actions?: Array<{ href: string; label: string; download?: string }>;
};

const statusPresentation = {
  published: { label: 'เผยแพร่', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  context: { label: 'ข้อมูลบริบท', className: 'border-amber-200 bg-amber-50 text-amber-700' },
  withheld: { label: 'ระงับเผยแพร่ชั่วคราว', className: 'border-rose-200 bg-rose-50 text-rose-700' },
};

function DatasetCard({ title, description, version, updated, frequency, owner, status, notice, actions = [] }: DatasetCardProps) {
  const presentation = statusPresentation[status];
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 md:p-6">
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            <span className={`rounded-full border px-3 py-1 text-sm font-bold ${presentation.className}`}>{presentation.label}</span>
          </div>
          <p className="mt-3 text-base leading-6 text-slate-700">{description}</p>
          <dl className="mt-3 grid gap-2 text-sm min-[350px]:grid-cols-2 xl:grid-cols-4">
            <div className="min-w-0 rounded-lg bg-slate-50 p-2.5"><dt className="text-slate-600">รุ่นข้อมูล</dt><dd className="mt-1 break-words font-semibold text-slate-800">{version}</dd></div>
            <div className="min-w-0 rounded-lg bg-slate-50 p-2.5"><dt className="text-slate-600">ปรับปรุง/ออกรุ่น</dt><dd className="mt-1 font-semibold text-slate-800">{updated}</dd></div>
            <div className="min-w-0 rounded-lg bg-slate-50 p-2.5"><dt className="text-slate-600">ความถี่</dt><dd className="mt-1 font-semibold text-slate-800">{frequency}</dd></div>
            <div className="min-w-0 rounded-lg bg-slate-50 p-2.5"><dt className="text-slate-600">ผู้ดูแลข้อมูล</dt><dd className="mt-1 font-semibold text-slate-800">{owner}</dd></div>
          </dl>
          <p className={`mt-4 rounded-lg border p-3 text-sm leading-6 ${status === 'withheld' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-white text-slate-700'}`}>{notice}</p>
        </div>
        <div className="flex min-w-[190px] flex-col gap-2 lg:pt-1">
          {actions.map(action => (
            <a key={action.href} href={action.href} download={action.download} className="rounded-xl border border-teal-200 bg-white px-4 py-3 text-center text-base font-bold text-teal-800 transition hover:bg-teal-50 first:border-[#176b68] first:bg-[#176b68] first:text-white first:hover:bg-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300">
              {action.label}
            </a>
          ))}
          {!actions.length ? <span className="cursor-not-allowed rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-base font-bold text-slate-600" aria-disabled="true">ยังไม่เปิดให้ดาวน์โหลด</span> : null}
        </div>
      </div>
    </article>
  );
}

export default function OpenDataPage() {
  return (
    <div className="bl-ui min-h-screen bg-[#f4f7fa] pb-16 text-[#102238] [overflow-wrap:anywhere]">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white px-3 py-3 md:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <svg aria-hidden="true" className="hidden size-11 shrink-0 rounded-xl bg-teal-50 p-2.5 text-teal-800 min-[360px]:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>
            </svg>
            <div><h1 className="text-xl font-semibold md:text-2xl">ข้อมูลเปิดภาครัฐ</h1><p className="text-sm text-slate-600">Open Data · เทศบาลตำบลบ่อหลวง</p></div>
          </div>
          <Link href="/" aria-label="กลับหน้าหลัก" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 text-teal-800 hover:bg-teal-50 md:px-4">
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3Z"/></svg>
            <span className="hidden md:inline">กลับหน้าหลัก</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-3 py-4 md:px-6 md:py-8">
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 md:p-6" aria-labelledby="license-title">
          <h2 id="license-title" className="text-lg font-bold text-amber-700">ข้อกำหนดการใช้ข้อมูล</h2>
          <p className="mt-1 text-base text-slate-700">เทศบาลยังไม่ได้ประกาศสัญญาอนุญาตข้อมูลเปิด กรุณาตรวจสอบเงื่อนไขก่อนนำข้อมูลไปใช้หรือเผยแพร่ต่อ</p>
          <details><summary className="cursor-pointer pt-3 pb-1 font-bold text-teal-800 underline underline-offset-4">อ่านข้อกำหนดฉบับเต็ม</summary>
          <p className="mt-2 text-base leading-6 text-slate-700">
            เทศบาลยังไม่ได้ประกาศชื่อสัญญาอนุญาตข้อมูลเปิดอย่างเป็นทางการ การเปิดให้ดาวน์โหลดจึงไม่ควรถูกตีความว่าเป็น Public Domain หรือ Open Government License
            ผู้ใช้ควรอ้างอิงแหล่งที่มา ตรวจข้อจำกัดของแต่ละชุด และติดต่อเทศบาลก่อนเผยแพร่ต่อหรือใช้เชิงพาณิชย์
          </p>
          <p className="mt-2 text-sm text-amber-700">เมื่อเทศบาลอนุมัติสัญญาอนุญาตแล้ว ต้องอัปเดต catalog และหน้าชุดข้อมูลก่อนใช้ข้อความว่า “ใช้ได้ฟรี” หรือ “Open License”</p>
          </details>
        </section>

        <HotspotArchive />

        <section className="grid gap-2 md:grid-cols-3" aria-label="เอกสารกำกับชุดข้อมูล">
          <Link href="/open-data/catalog" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-600 focus-visible:outline-teal-800"><strong className="text-teal-800">Metadata Catalog</strong><span className="mt-1 block text-sm text-slate-600">เจ้าของ รุ่น วันที่ ความถี่ สถานะ และ checksum</span></Link>
          <Link href="/open-data/data-dictionary" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-600 focus-visible:outline-teal-800"><strong className="text-teal-800">Data Dictionary</strong><span className="mt-1 block text-sm text-slate-600">ความหมายฟิลด์และข้อมูลที่ถูกตัดออก</span></Link>
          <Link href="/open-data/gis-metadata" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-600 focus-visible:outline-teal-800"><strong className="text-teal-800">GIS Metadata</strong><span className="mt-1 block text-sm text-slate-600">CRS, provenance, ข้อจำกัด และ SHA-256</span></Link>
        </section>

        <section className="space-y-5" aria-label="รายการชุดข้อมูล">
          <DatasetCard
            title="ข้อมูลสรุปการรับแจ้งเหตุสาธารณะ"
            description="ชุดข้อมูลลดความเสี่ยงด้าน PDPA เหลือเฉพาะวันที่ ประเภทเหตุ ระดับความรุนแรง หมู่บ้าน และสถานะ ไม่รวมข้อความอิสระหรือพิกัด"
            version="incidents-public-v1.0"
            updated="ณ เวลาดาวน์โหลด"
            frequency="cache ประมาณ 60 วินาที"
            owner="เทศบาลตำบลบ่อหลวง"
            status="published"
            notice="CSV มี checksum ใน Digest/ETag header และป้องกัน CSV formula injection; JSON API คืน field allowlist ชุดเดียวกัน"
            actions={[
              { href: '/api/open-data/incidents', label: 'ดาวน์โหลด CSV' },
              { href: '/api/reports', label: 'เปิด JSON API' },
            ]}
          />
          <DatasetCard
            title="ศูนย์พักพิงและจุดปลอดภัย"
            description="พิกัด 17 แห่งเดิมเป็นข้อมูล hard-coded ที่ยังไม่มีหลักฐานการตรวจรับรอง วันสำรวจ และเจ้าของข้อมูล จึงระงับการดาวน์โหลดเพื่อป้องกันการนำพิกัดที่คลาดเคลื่อนไปใช้ในเหตุฉุกเฉิน"
            version="ยังไม่มีรุ่นที่รับรอง"
            updated="รอตรวจภาคสนาม"
            frequency="หลังเจ้าหน้าที่รับรอง"
            owner="รอยืนยันผู้รับผิดชอบ"
            status="withheld"
            notice="เปิดเผยได้เมื่อมีผู้ตรวจสอบ วันที่ตรวจ พิกัดที่ยืนยัน ประเภทความพร้อม ความจุ ช่องทางติดต่อ และรอบทบทวนข้อมูล"
          />
          <DatasetCard
            title="ขอบเขตตำบลบ่อหลวง"
            description="GeoJSON สำหรับแสดงและวิเคราะห์ภาพรวมระดับตำบล ไม่ใช่แนวเขตทางกฎหมายหรือข้อมูลระดับแปลง"
            version="boundary-2026.09.28.1"
            updated="28 ก.ย. 2569 (วันออกรุ่น)"
            frequency="เมื่อผ่านการตรวจสอบ"
            owner="เทศบาลตำบลบ่อหลวง (ผู้ดูแลสำเนา)"
            status="published"
            notice="ไฟล์ต้นทางไม่บันทึกหน่วยงานเจ้าของและวันที่สำรวจ โปรดตรวจ GIS Metadata และ checksum ก่อนใช้"
            actions={[{ href: '/geojson/boluang.json', label: 'ดาวน์โหลด GeoJSON', download: 'boluang-boundary.geojson' }]}
          />
          <DatasetCard
            title="พื้นที่ความไวต่อดินถล่ม"
            description="Polygon ระดับความไวต่อดินถล่มสำหรับบริบทการวางแผน ไม่ใช่จุดเกิดเหตุภาคสนามและไม่ใช่ประกาศเตือนภัย"
            version="landslide-2026.09.28.1"
            updated="28 ก.ย. 2569 (วันออกรุ่น)"
            frequency="เมื่อผ่านการตรวจสอบ"
            owner="รอยืนยันหน่วยงานต้นทาง"
            status="context"
            notice="นำข้อความอ้างหน่วยงานเดิมออกจนกว่าจะมีหลักฐาน provenance; ห้ามใช้ชั้นข้อมูลนี้เพียงชุดเดียวเพื่อสั่งอพยพหรือตัดสินความปลอดภัย"
            actions={[{ href: '/geojson/boluang_landslide_risk.json', label: 'ดาวน์โหลด GeoJSON', download: 'boluang-landslide-susceptibility.geojson' }]}
          />
          <DatasetCard
            title="ขอบเขต 13 หมู่บ้าน"
            description="GeoJSON สำหรับการวิเคราะห์ระดับหมู่บ้าน ใช้รหัสคงที่ moo-1 ถึง moo-13 หลัง normalization ไม่ใช่แนวเขตกรรมสิทธิ์ที่ดิน"
            version="villages-2026.09.28.1"
            updated="28 ก.ย. 2569 (วันออกรุ่น)"
            frequency="เมื่อผ่านการตรวจสอบ"
            owner="เทศบาลตำบลบ่อหลวง (ผู้ดูแลสำเนา)"
            status="published"
            notice="ชื่อเดิมอ้างถึงแผนที่ภาษี แต่ source file ไม่มี provenance และวันที่สำรวจ จึงต้องใช้พร้อมคำเตือนนี้"
            actions={[{ href: '/geojson/block.json', label: 'ดาวน์โหลด GeoJSON', download: 'boluang-village-boundaries.geojson' }]}
          />
        </section>
      </main>
    </div>
  );
}

