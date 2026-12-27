import {MapContainer,GeoJSON,CircleMarker,Popup,Tooltip} from 'react-leaflet'
import type {VillageContext} from '@/lib/gis/area-context'
import type {Row} from '@/lib/staff/patrol-stats'
import 'leaflet/dist/leaflet.css'
export default function PatrolPlot({zones,rows}:{zones:VillageContext[],rows:(Row&{v:string})[]}){
 const points=new Map<string,typeof rows>()
 for(const r of rows){
 const key=r.lat+','+r.lng
 points.set(key,[...(points.get(key)||[]),r])
 }
 return <MapContainer bounds={zones.map(z=>[z.lat,z.lng] as [number,number])} zoomSnap={0.25} boundsOptions={{padding:[46,46]}} scrollWheelZoom={false} style={{height:355,background:'#f0fdfa',borderRadius:16,zIndex:0}}>
 {zones.map(z=><GeoJSON key={z.id} data={z.feature as unknown as GeoJSON.Feature} style={{color:'#0f766e',weight:1,fillOpacity:0.1}}><Tooltip>{z.name}</Tooltip></GeoJSON>)}
 {[...points].map(([k,list])=><CircleMarker key={k} center={[list[0].lat,list[0].lng]} radius={8} pathOptions={{color:'white',weight:2,fillOpacity:1,fillColor:list.some(r=>r.result==='พบไฟป่า')?'#be123c':'#0369a1'}}><Popup><div className="max-h-44 overflow-auto">{list.map((r,i)=><p key={i}>{r.v} · {r.time.replace('T',' ')}<br/>{r.source} · {r.result} · {r.ways.join(', ')}</p>)}</div></Popup></CircleMarker>)}
 </MapContainer>
}
