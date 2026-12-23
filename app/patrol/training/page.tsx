'use client'
import dynamic from 'next/dynamic'
import {useState} from 'react'
import {villageContexts} from '@/lib/gis/area-context'
import {locate,villageName,type Target} from '@/lib/gis/patrol-location'
import {assessment} from '@/lib/hotspot/boundary'
import blocks from '@/public/geojson/block.json'
const villages=villageContexts(blocks)
const MapView=dynamic(()=>import('../PatrolMap'),{ssr:false})
const control='w-full rounded-xl border border-slate-300 bg-white p-3'
export default function Training(){
 const [point,pick]=useState<Target|null>(null)
 const [done,finish]=useState(false)
 const village=point&&assessment(point.lat,point.lng).inside&&locate(point,villages)
 return <main className="min-h-screen bg-slate-50 text-slate-900">
 <header className="sticky top-0 z-[1100] bg-amber-200 p-3 text-center font-bold">ฝึกอบรม · ไม่บันทึกจริง · ไม่ส่ง LINE</header>
 <div className="mx-auto grid max-w-7xl gap-4 p-3 lg:grid-cols-[1fr_370px]">
 <div className="h-[42svh] overflow-hidden rounded-xl lg:h-[80svh] [&_.leaflet-container]:h-full"><MapView villages={villages} selected={village?village.id:''} point={point} targets={[]} choose={t=>{if(!done)pick(t)}}/></div>
 <section className="space-y-4">
 <h1 className="text-xl font-bold">ฝึกรายงานภารกิจ · บ่อหลวง</h1>
 <p role="status" className="rounded-xl bg-teal-100 p-3 font-bold">{village?villageName(village):point?'ระบุหมู่บ้านไม่ได้ กรุณาเลือกใหม่':'แตะแผนที่ในเขต 13 หมู่บ้าน'}</p>
 {done?<div role="status">ฝึกเสร็จแล้ว ไม่มีการส่งข้อมูลหรือรูปภาพ<button className={control} onClick={()=>{pick(null);finish(false)}}>ฝึกอีกครั้ง</button></div>:
 <form className="space-y-4" onSubmit={e=>{e.preventDefault();if(village)finish(true)}}>
 <label className="block">ที่มาของภารกิจ<select className={control}><option>ลาดตระเวนพบเอง</option><option>ประชาชนแจ้งเหตุ</option><option>ดาวเทียมตรวจพบ</option></select></label>
 <label className="block">ชุดปฏิบัติการ (ใช้ชื่อสมมติ)<input className={control} required autoComplete="off"/></label>
 <label className="block">ภาพฝึกบนเครื่อง<input className={control} required type="file" accept="image/*"/></label>
 <label className="block">ผลการตรวจ<select required className={control}><option value="">เลือกผล</option><option>ไม่พบไฟ</option><option>พบกลุ่มควัน</option><option>พบไฟป่า</option></select></label>
 <button disabled={!village} className="w-full rounded-xl bg-teal-800 p-3 font-bold text-white disabled:opacity-50">จำลองการส่งรายงาน</button>
 </form>}
 <a className="block p-3 text-center underline" href="/patrol">ออกจากการฝึกไปหน้าปฏิบัติงานจริง</a>
 </section></div></main>
}
