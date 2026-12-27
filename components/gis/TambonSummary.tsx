'use client'
import {useEffect,useRef,useState} from 'react'
import {assessment} from '@/lib/hotspot/boundary'
import {weather,dust,localCount} from '@/lib/environment/tambon'
import type {AreaContext} from '@/lib/gis/area-context'

const icons=['M4 18h14a4 4 0 0 0 0-8 6 6 0 0 0-11 2 3 3 0 0 0-3 6Z M5 3v2M1 8h2M9 4 8 6','M12 2c1 6-7 7-7 13a7 7 0 0 0 14 0c0-4-2-6-3-7l-2 4c1-5 0-8-2-10Z','M3 8h10a3 3 0 1 0-3-3M2 12h17a2 2 0 1 0-2-2M5 16h9a3 3 0 1 1-3 3','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2']
const clock=(ms:number)=>new Date(ms).toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'})
const read=async(url:string)=>{
  const res=await fetch(url,{signal:AbortSignal.timeout(25000)})
  if(!res.ok)throw Error()
  return res.json()
}
export default function TambonSummary({villages,describe,showFire}:{villages:AreaContext[],describe:(n:number)=>string,showFire:()=>void}){
  const [w,W]=useState<ReturnType<typeof weather>>(null)
  const [d,D]=useState<ReturnType<typeof dust>>(null)
  const [f,F]=useState<{count:number,at:number}|null>(null)
  const [checked,C]=useState(0)
  const [panel,P]=useState(0)
  const modal=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    let live=true,busy=false
    const update=async()=>{
      if(busy||document.hidden)return
      busy=true
      const coords=new URLSearchParams({latitude:villages.map(v=>v.lat.toFixed(5)).join(','),longitude:villages.map(v=>v.lng.toFixed(5)).join(','),timeformat:'unixtime',forecast_days:'1'}).toString()
      const batch=(url:string)=>villages.length===13?read(url):Promise.resolve([])
      await Promise.all([
        batch('https://api.open-meteo.com/v1/forecast?'+coords+'&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m,precipitation').then(x=>{if(live)W(weather(x,Date.now()))}).catch(()=>{if(live)W(null)}),
        batch('https://air-quality-api.open-meteo.com/v1/air-quality?'+coords+'&past_days=1&hourly=pm2_5').then(x=>{if(live)D(dust(x,Date.now()))}).catch(()=>{if(live)D(null)}),
        read('/api/environment/summary?window=24h').then(x=>{
          const at=Date.parse(x.fetchedAt),fire=x.fire
          const count=fire?.state==='ready'&&fire.completeWindow&&Date.now()-at<1200000&&Date.now()>=at-60000
            ?localCount(fire.hotspots,at,(lat,lng)=>assessment(lat,lng).inside):null
          if(live)F(count==null?null:{count,at})
        }).catch(()=>{if(live)F(null)})
      ])
      busy=false
      if(live)C(Date.now())
    }
    void update()
    const timer=setInterval(update,600000)
    document.addEventListener('visibilitychange',update)
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',update)}
  },[villages])
  const absent=checked?'ไม่มีข้อมูล':'กำลังตรวจสอบ'
  const items=[
    [w?w.temp+'°C':'—',w?describe(w.code):absent,'สภาพอากาศ'],
    [f?f.count+' จุด':'—','จุดความร้อน 24 ชม.','จุดความร้อนในเขตบ่อหลวง'],
    [d?d.avg.toFixed(1)+' µg/m³':'—','PM2.5 เฉลี่ย 24 ชม.','PM2.5 เฉลี่ย 24 ชั่วโมง'],
    [checked?clock(checked)+' น.':'—',checked?new Date(checked).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bangkok'}):absent,'ตรวจสอบล่าสุด']
  ]
  return <div className="bl-summary" role="group" aria-label="ภาพรวมตำบลบ่อหลวง">
    {items.map(([value,label,title],i)=><button key={title} type="button" aria-haspopup="dialog" aria-label={title+' '+(value==='—'?absent:value)+' '+label} onClick={()=>{P(i);modal.current?.showModal()}}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={icons[i]}/></svg>
      <span><strong style={{color:i===1&&f?.count?'#b45309':i===2&&d&&d.avg>37.5?d.avg>75?'#b91c1c':'#b45309':undefined}}>{value}</strong><small>{label}</small></span>
    </button>)}
    <dialog ref={modal} aria-labelledby="bl-summary-title" className="m-auto w-[min(92vw,460px)] rounded-xl bg-white p-5 text-sm text-slate-700 backdrop:bg-slate-900/30">
      <div className="flex items-center justify-between gap-2 mb-3"><h2 id="bl-summary-title" className="font-semibold text-base">{items[panel][2]}</h2><button type="button" className="p-2 text-cyan-800" onClick={()=>modal.current?.close()}>ปิด</button></div>
      {panel===0&&(w?<p>{w.temp}°C · {describe(w.code)} · {clock(w.time)} น.<br/>ความชื้น {w.humidity}% · ลม {w.wind} กม./ชม.<br/>ฝน 15 นาทีล่าสุด {w.rain} มม.</p>:absent)}
      {panel===1&&<><p>{f?f.count+' จุดตรวจพบใน 24 ชั่วโมงถึง '+clock(f.at)+' น. · NASA FIRMS VIIRS':'ยังยืนยันข้อมูลย้อนหลังครบ 24 ชั่วโมงไม่ได้'}<br/>ดาวเทียมอาจตรวจพบเหตุเดียวกันหลายครั้ง</p><button type="button" className="mt-3 text-cyan-800 underline" onClick={()=>{modal.current?.close();showFire()}}>เปิดชั้นจุดความร้อนรัศมี 50 กม. และดูรายการในเขต</button></>}
      {panel===2&&(d?<><p>{d.avg.toFixed(1)} µg/m³ · {d.level}</p>
        <div className="mt-4 flex h-24 items-end gap-0.5 border-b border-slate-300" role="img" aria-label="ค่าฝุ่นรายชั่วโมง เรียงจากเก่าไปใหม่">{d.series.map(x=><span key={x.time} title={clock(x.time)+' น. '+x.value.toFixed(1)+' µg/m³'} className="flex-1 bg-slate-400" style={{height:100*x.value/Math.max(1,...d.series.map(y=>y.value))+'%'}}/>)}</div>
        <div className="flex justify-between text-xs"><span>เมื่อวาน {clock(d.series[0].time)}</span><span>ถึง {clock(d.end)} น.</span></div></>:absent+' · ต้องมีข้อมูลครบ 24 ชั่วโมงทั้ง 13 จุด')}
      {panel===3&&<p>ตรวจทุก 10 นาทีขณะเปิดหน้าเว็บ · เวลาไทย<br/>อากาศ {w?clock(w.time)+' น.':absent}<br/>จุดความร้อน {f?clock(f.at)+' น.':absent} · NASA FIRMS<br/>ฝุ่นเฉลี่ยถึง {d?clock(d.end)+' น.':absent}<br/>เครื่องหมาย — หมายถึงยังยืนยันค่าไม่ได้</p>}
      {panel!==1&&<p className="mt-3 text-xs leading-5 text-slate-500">Open-Meteo · ค่าแบบจำลองเฉลี่ยจากจุดตัวแทน 13 หมู่บ้าน ให้น้ำหนักเท่ากัน สภาพท้องฟ้าใช้ค่าที่พบบ่อยที่สุด</p>}
    </dialog>
  </div>
}
