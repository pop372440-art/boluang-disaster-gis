import {containsPoint,villageContexts} from '../../../lib/gis/area-context.ts'
import {locate,villageName} from '../../../lib/gis/patrol-location.ts'
import {day} from '../../../lib/fire/model.ts'
import type {PolygonGeometry} from '../../../lib/radar/geojson-validation.ts'
import boundary from '../../../public/geojson/boluang.json' with {type:'json'}
import blocks from '../../../public/geojson/block.json' with {type:'json'}
import archive from './modis.json' with {type:'json'}

export const zones=villageContexts(blocks)
export type Spot={lat:number,lng:number,at:number,satellite:string}
export type Cell={lat:number,lng:number,index:number,date:string,name:string}
export const inside=(lat:number,lng:number)=>boundary.features.some(f=>containsPoint([lng,lat],f.geometry as PolygonGeometry))
export function nameAt(p:{lat:number,lng:number}){
 const v=locate(p,zones)
 return v?villageName(v):'รอตรวจแนวเขตหมู่บ้าน'
}
const size=463.312716528
export const rai=size*size/1600
// ORNL DAAC MCD64A1 061 Burn_Date subset, tile h27v07, 81×81, MODIS sinusoidal.
export function corner(i:number,x=.5,y=.5):[number,number]{
 const phi=(1997341.12+(81-Math.floor(i/81)-y)*size)/6371007.181
 return [phi*180/Math.PI,(10377278.25+(i%81+x)*size)/6371007.181/Math.cos(phi)*180/Math.PI]
}
const months:Record<string,{partial:boolean,cells:number[][]}>=archive
export const cells:Cell[]=Object.entries(months).flatMap(([m,a])=>a.cells.flatMap(([index,d])=>{
 const [lat,lng]=corner(index)
 if(!inside(lat,lng))return []
 return [{lat,lng,index,date:new Date(Date.UTC(+m.slice(0,4),0,d)).toISOString().slice(0,10),name:nameAt({lat,lng})}]
}))
export function span(from:string,to:string){
 const a=[]
 for(let m=from.slice(0,7);m<=to.slice(0,7);){
  a.push(m)
  const dt=new Date(m+'-01T00:00:00Z');dt.setUTCMonth(dt.getUTCMonth()+1);m=dt.toISOString().slice(0,7)
 }
 return a
}
export function burn(from:string,to:string,name=''){
 const dates=span(from,to),loaded=dates.filter(m=>months[m])
 const list=cells.filter(c=>c.date>=from&&c.date<=to&&(!name||c.name===name))
 const unique=Array.from(new Map(list.map(c=>[c.index,c])).values())
 const partial=loaded.length!==dates.length||loaded.some(m=>months[m].partial)
 return {unique,partial,area:loaded.length?Math.round(rai*unique.length):null,coverage:loaded.length+'/'+dates.length+' เดือน'+(partial?' · ข้อมูลบางส่วน':'')}
}
export function distance(a:{lat:number,lng:number},b:{lat:number,lng:number}){
 return Math.hypot((a.lat-b.lat)*110.7,(a.lng-b.lng)*111.32*Math.cos(a.lat*Math.PI/180))
}
export function uniqueSpots(points:Spot[],from:string,to:string){
 return Array.from(new Map(points.filter(p=>Number.isFinite(p.at)&&day(p.at)>=from&&day(p.at)<=to&&inside(p.lat,p.lng)).map(p=>[p.at+'|'+p.lat+'|'+p.lng,p])).values())
}
export function edgeKm(p:Spot,g:PolygonGeometry){
 if(containsPoint([p.lng,p.lat],g))return 0
 const rings=g.type==='Polygon'?g.coordinates as number[][][]:(g.coordinates as number[][][][]).flat()
 let best=Infinity
 const dx=111.32*Math.cos(p.lat*Math.PI/180)
 for(const ring of rings)for(let i=1;i<ring.length;i++){
  const [x,y]=ring[i-1],a=(x-p.lng)*dx,b=(y-p.lat)*110.7,u=(ring[i][0]-x)*dx,v=(ring[i][1]-y)*110.7
  const f=Math.max(0,Math.min(1,-(a*u+b*v)/(u*u+v*v||1)))
  best=Math.min(best,Math.hypot(a+u*f,b+v*f))
 }
 return best
}
export function repeated(name:string,to:string){
 const years=new Map<number,Set<string>>()
 for(const c of cells)if(c.name===name&&c.date<=to){
  const set=years.get(c.index)||new Set<string>()
  years.set(c.index,set.add(c.date.slice(0,4)))
 }
 return Array.from(years.values()).filter(s=>s.size>=2).length
}
