import {villageName} from '@/lib/gis/patrol-location'
import {zones,corner,type Cell,type Spot} from './analysis'
import type {Flags} from './Scene'
import {type Forest,colour,visible} from './forests'
import type {Incident} from '@/lib/fire/model'
import {confirmed} from '@/lib/fire/model'

// A standalone vector map avoids browser print timing and tile gaps.
export default function PrintMap({village,counts,hot,burn,flags,rows,forests}:{village:string,counts:Record<string,number>,hot:Spot[],burn:Cell[],flags:Flags,rows:Incident[],forests?:Forest[]}){
 const x=(lng:number)=>(lng-98.38)*105.8
 const y=(lat:number)=>(18.13-lat)*110.7
 const xy=([lng,lat]:number[])=>x(lng).toFixed(3)+','+y(lat).toFixed(3)
 function path(c:unknown):string{
  if(!Array.isArray(c)||!Array.isArray(c[0]))return ''
  return typeof c[0][0]==='number'?'M'+c.map(xy).join('L')+'Z':c.map(path).join('')
 }
 const focus=zones.find(z=>villageName(z)===village)
 const drawn=rows.filter(r=>confirmed(r.state))
 return <svg className="printMap" viewBox="-32 -19 64 38" aria-label="แผนที่สรุปตำบลบ่อหลวง" fillRule="evenodd">
 <rect x="-32" y="-19" width="64" height="38" fill="#f1f6f6"/>
 {forests?.filter(f=>visible(f,flags)).map(f=><path key={f.code} d={path(f.geom.coordinates)} fill={colour(f)} fillOpacity={f.kind==='reference'?0:.24} stroke={colour(f)} strokeDasharray={f.kind==='reference'?'.4 .2':undefined} strokeWidth=".12"/>)}
 {zones.map(v=><path key={v.id} d={path(v.feature.geometry.coordinates)} stroke="#145c59" strokeWidth={focus===v ? .34 : .1} fill={counts[villageName(v)]?'#ffcf98':focus&&focus!==v?'#e1e8eb':'#d4ebe8'} fillOpacity={flags.park||flags.reserve?.25:.75}/>)}
 {flags.burn&&burn.map(c=><polygon key={c.index} points={[[0,0],[0,1],[1,1],[1,0]].map(([a,b])=>xy(corner(c.index,a,b).reverse())).join(' ')} fill="#ae2748"/>)}
 {flags.hot&&hot.map((p,i)=><circle key={i} cx={x(p.lng)} cy={y(p.lat)} r=".29" fill="#fb9909" stroke="#932b0c" strokeWidth=".07"/>)}
 {drawn.map(p=><circle key={p.id} cx={x(p.lng)} cy={y(p.lat)} r=".5" fill="#c02020"/>)}
 {zones.map(z=><text key={z.id} x={x(z.lng)} y={y(z.lat)} fill="#143b41" textAnchor="middle" fontSize="1.1" stroke="white" strokeWidth=".2" paintOrder="stroke">{String(z.feature.properties.moo)}</text>)}
 <text x="-30" y="-16" fontSize="1.6" fill="#16454b">↑ N</text><path d="M-30 16h5" stroke="#16454b" strokeWidth=".24"/><text x="-30" y="15" fontSize="1.2">5 km</text>
 </svg>
}
