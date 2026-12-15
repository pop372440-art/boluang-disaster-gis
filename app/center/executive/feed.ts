import {useEffect,useState} from 'react'
import {day} from '@/lib/fire/model'
import {span,type Spot} from './analysis'

export type Weather={pm:number|null,temp:number|null,wind:number|null,dir:number|null,time:string,airTime:string,source:string,ready:boolean,points:Spot[]}
const cache=new Map<string,{time:number,points:Spot[]}>()
export function useFeed(from:string,to:string){
 const [sky,set]=useState<Weather>(),[error,fail]=useState(false)
 const [archive,save]=useState<{points:Spot[],loaded:number,want:number,done:boolean}>({points:[],loaded:0,want:0,done:false})
 useEffect(()=>{
  const abort=new AbortController()
  fetch('/api/environment/summary',{signal:abort.signal}).then(async r=>{
   if(!r.ok)throw Error()
   const {weather,airQuality,fire}=await r.json()
   const w=weather?.current,a=airQuality?.current
   const points:Spot[]=(fire.hotspots||[]).map((p:{latitude:number,longitude:number,acquiredAt:string,satellite:string})=>({lat:p.latitude,lng:p.longitude,at:Date.parse(p.acquiredAt),satellite:p.satellite}))
   set({pm:a?.pm2_5??null,temp:w?.temperature_2m??null,wind:w?.wind_speed_10m??null,dir:w?.wind_direction_10m??null,time:w?.time,airTime:a?.time,source:fire.source,ready:fire.state==='ready',points})
  }).catch(()=>{if(!abort.signal.aborted)fail(true)})
  return ()=>abort.abort()
 },[])
 useEffect(()=>{
  const abort=new AbortController()
  async function read(){
   const months=span(from,to),want=months.length
   let loaded=0
   const points:Spot[]=[]
   for(const m of months.reverse()){
    if(abort.signal.aborted)return
    if(m<'2024-01'||(from===day()&&to===day()))continue
    try{
     let item=cache.get(m)
     if(!item||Date.now()-item.time>600000){
      const r=await fetch('/api/executive/archive?month='+m,{signal:abort.signal})
      if(!r.ok)continue
      const d=await r.json()
      item={time:Date.now(),points:d.points.map((p:Spot)=>({...p,satellite:d.source}))}
      cache.set(m,item)
     }
     points.push(...item.points)
     loaded++
     save({points:points.slice(),loaded,want,done:false})
    }catch{if(abort.signal.aborted)return}
   }
   if(!abort.signal.aborted)save({points,loaded,want,done:true})
  }
  read()
  return ()=>abort.abort()
 },[from,to])
 return {sky,error,archive}
}
