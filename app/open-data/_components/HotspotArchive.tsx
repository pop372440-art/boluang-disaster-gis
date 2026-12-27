'use client'

import { useEffect, useRef, useState } from 'react'
import HotspotDetail from '@/components/gis/HotspotDetail'
import { satelliteName } from '@/lib/hotspot/record'

type Point = Record<string, unknown> & {
  latitude: number
  longitude: number
  acquiredAt: string
  satellite: string
  ID_Hotspot: string
  tambon: string
  district: string
  province: string
  sample: boolean
}

export default function HotspotArchive() {
  const [points, setPoints] = useState<Point[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  const [selected, select] = useState<Point | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    setError(false)
    fetch('/api/fire/references', {signal: controller.signal}).then(async response => {
      if (!response.ok) throw Error()
      const data = await response.json()
      if (!Array.isArray(data.points)) throw Error()
      if (!controller.signal.aborted) setPoints(data.points)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [attempt])

  const records = points?.filter(p => p.sample === false) ?? []
  const samples = points?.filter(p => p.sample === true) ?? []
  function rows(items: Point[]) {
    return <ul className="max-h-96 divide-y divide-slate-200 overflow-auto">
      {items.map((p, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0 break-words">
          <strong>{satelliteName(p.satellite)} {p.ID_Hotspot} · {[p.tambon,p.district,p.province].filter(Boolean).join(' / ') || 'ไม่ระบุพื้นที่'}</strong>
          <p className="mt-1 text-sm text-slate-600">{new Date(p.acquiredAt).toLocaleString('th-TH', {dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'})} น. · {p.latitude}, {p.longitude}</p>
        </div>
        <button type="button" className="min-h-11 rounded-lg border border-teal-300 bg-white px-3 font-semibold text-teal-900"
          onClick={() => { select(p); dialog.current?.showModal() }}>ดูรายละเอียดและดาวน์โหลด</button>
      </li>)}
    </ul>
  }

  return <section id="hotspot-archive" aria-labelledby="archive-title" className="scroll-mt-40 rounded-xl border border-slate-200 bg-white p-4 md:p-6">
    <h2 id="archive-title" className="text-lg font-bold">ทะเบียนจุดความร้อนนอกเขตบ่อหลวงย้อนหลัง 30 วัน</h2>
    <p className="mt-1 text-sm text-slate-600">ข้อมูลอ้างอิงสำหรับหน่วยงานข้างเคียง · เวลาไทย · ดาวน์โหลด Excel และ KML รายจุด · ไม่แจ้งเตือนผ่าน LINE</p>
    {error ? <button className="mt-3 min-h-11 underline" onClick={() => retry(n => n+1)}>โหลดทะเบียนไม่ได้ ลองอีกครั้ง</button> :
      !points ? <p role="status">กำลังโหลดทะเบียน…</p> : <>
        <h3 className="mt-4 font-semibold text-teal-900">รายการย้อนหลัง {records.length} จุด</h3>
        {records.length ? rows(records) : <p className="text-sm text-slate-600">ไม่มีรายการในทะเบียนช่วงนี้</p>}
        {samples.length > 0 && <details className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4">
          <summary className="cursor-pointer py-3 font-bold text-amber-900">ไฟล์ตัวอย่าง ({samples.length}) · แยกจากยอดทะเบียน</summary>
          {rows(samples)}
        </details>}
      </>}
    <dialog ref={dialog} onClose={() => select(null)} aria-label="รายละเอียดทะเบียนย้อนหลัง" className="fixed inset-0 m-auto overflow-hidden rounded-xl bg-white p-0 backdrop:bg-slate-950/40">
      <button type="button" autoFocus aria-label="ปิดรายละเอียด" className="absolute right-0 top-0 z-20 h-11 w-11 text-xl text-white" onClick={() => dialog.current?.close()}>×</button>
      {selected && <HotspotDetail point={selected} villages={[]}/>}
    </dialog>
  </section>
}

