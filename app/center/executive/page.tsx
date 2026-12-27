'use client'
import {useEffect,useState} from 'react'
import CenterNav from '@/components/center/CenterNav'
import PatrolStats from './PatrolStats'
import Weather from '../../executive/Weather'
import FireBrief from '../../executive/FireBrief'
import Command from './Command'
import './command.css'

export default function Executive(){
 const [fire,set]=useState<boolean|'patrol'>(true)
 useEffect(()=>{if(location.hash==='#weather'||location.search.includes('area='))set(false)},[])
 return <><div className="firetabs flex flex-wrap justify-center gap-2 bg-white p-2"><button aria-pressed={fire===true} onClick={()=>set(true)}>สถานการณ์ไฟป่า</button><button aria-pressed={fire==='patrol'} onClick={()=>set('patrol')}>ภารกิจลาดตระเวน</button><button aria-pressed={!fire} onClick={()=>set(false)}>อากาศและน้ำ</button></div>
 <main hidden={fire!==true} className="command min-h-screen bg-slate-50"><CenterNav/><FireBrief panel={Command}/></main> {fire==='patrol'&&<main className="min-h-screen bg-slate-50"><CenterNav/><PatrolStats/></main>}{!fire&&<Weather/>}</>
}

