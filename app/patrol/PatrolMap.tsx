'use client'
import {useEffect,useRef} from 'react'
import {CircleMarker,Tooltip,useMap} from 'react-leaflet'
import FieldMap from '@/components/gis/FieldMap'
import type {Target} from '@/lib/gis/patrol-location'

type Props={point:Target|null;targets:Target[];choose:(t:Target)=>void;hint:string}
function MissionPoints({point,targets,choose}:Props){
 const map=useMap()
 const previous=useRef('')
 useEffect(()=>{
  const key=targets.map(t=>[t.lat,t.lng].join(',')).join('|')
  if(!point&&key&&key!==previous.current){
   map.fitBounds(targets.map(t=>[t.lat,t.lng] as [number,number]),{padding:[64,72],maxZoom:14,animate:false})
  }
  previous.current=key
 },[map,point,targets])
 useEffect(()=>{
  if(point)map.setView([point.lat,point.lng],Math.max(point.label.startsWith('GPS')?16:14,map.getZoom()),{animate:false})
 },[map,point])
 return <>{targets.map((t,i)=><CircleMarker key={i} center={[t.lat,t.lng]} radius={11} bubblingMouseEvents={false}
  pathOptions={{color:'white',weight:2,fillOpacity:1,fillColor:t.source==='ดาวเทียม'?'#dc2626':'#2563eb'}}
  eventHandlers={{click:()=>choose(t)}}><Tooltip>{t.label}</Tooltip></CircleMarker>)}</>
}
export default function PatrolMap(props:Props){
 return <FieldMap point={props.point} hint={props.hint} onPick={p=>props.choose({...p,source:'ลาดตระเวน',label:'แตะแผนที่'})}>
   <MissionPoints {...props}/>
 </FieldMap>
}
