'use client'
import {useState,useEffect} from 'react'
import CenterNav from '@/components/center/CenterNav'
import Weather from './Weather'
import FireBrief from './FireBrief'
export default function ExecutiveSituationOverview(){
 const [fire,set]=useState(true)
 useEffect(()=>{if(location.hash==='#weather'||location.search)set(false)},[])
 return <><div className="firetabs flex justify-center gap-2 bg-white p-2"><button aria-pressed={fire} onClick={()=>set(true)}>สถานการณ์ไฟป่า</button><button aria-pressed={!fire} onClick={()=>set(false)}>อากาศและน้ำ</button></div>{fire?<main className="min-h-screen bg-slate-50"><CenterNav/><FireBrief/></main>:<Weather/>}</>
}
