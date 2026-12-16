import {base} from './notify.ts'
import {localPoint,thaiTime} from './record.ts'

export type Stats={month:number|null,previous:number|null,season:number|null,year:number}
export async function statistics(end:number):Promise<Stats>{
 const current=thaiTime(end).slice(0,7),year=+current.slice(0,4),month=+current.slice(5)
 const archive=new Map<string,Promise<number|null>>()
 function read(y:number,m:number){
  const key=y+'-'+String(m).padStart(2,'0')
  if(!archive.has(key))archive.set(key,(async()=>{
   const r=await fetch(base+'/api/executive/archive?month='+key,{signal:AbortSignal.timeout(13000)})
   if(!r.ok)return null
   const body=await r.json()
   if(!body.source?.startsWith('VIIRS_NOAA20')||!Array.isArray(body.points))return null
   const limit=m===month?Date.parse(key+'-'+thaiTime(end).slice(8,10)+'T07:00:00+07:00'):Infinity
   if(m===month&&thaiTime(limit).slice(0,7)!==key)return null
   const ids=new Set<string>()
   for(const p of body.points){
    if(!Number.isFinite(p.at)||!localPoint(p.lat,p.lng))return null
    if(p.at<limit&&thaiTime(p.at).slice(0,7)===key)ids.add([p.lat,p.lng,p.at].join('|'))
   }
   return ids.size
  })().catch(()=>null))
  return archive.get(key)!
 }
 const [total,previous,...season]=await Promise.all([read(year,month),read(year-1,month),...Array.from({length:Math.min(5,month)},(_,i)=>read(year,i+1))])
 return {year,month:total,previous,season:season.every(n=>n!==null)?season.reduce((a,b)=>a+b,0):null}
}
export async function meanDust(end:number){
 const q=new URLSearchParams({latitude:'18.1633',longitude:'98.3744',timezone:'Asia/Bangkok',past_days:'1',forecast_days:'1',hourly:'pm2_5'})
 const res=await fetch('https://air-quality-api.open-meteo.com/v1/air-quality?'+q,{signal:AbortSignal.timeout(8500)})
 if(!res.ok)return null
 const {hourly}=await res.json()
 let sum=0
 for(let i=1;i<=24;i++){
  const j=hourly.time.indexOf(thaiTime(end-i*3600000))
  const n=hourly.pm2_5[j]
  if(!Number.isFinite(n)||n<0)return null
  sum+=n
 }
 return Math.round(sum/24*10)/10
}
