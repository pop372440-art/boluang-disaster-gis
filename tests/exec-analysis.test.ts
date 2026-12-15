import test from 'node:test'
import assert from 'node:assert/strict'
import {zones,burn,span,inside,cells,uniqueSpots,edgeKm,nameAt} from '../app/center/executive/analysis.ts'
import places from '../app/center/executive/settlements.json' with {type:'json'}
test('real MODIS coverage, missing months and repeated grids',()=>{
 assert.equal(span('2024-01-01','2026-09-30').length,33)
 assert.equal(burn('2026-12-01','2026-12-15').area,null)
 const y=burn('2024-01-01','2026-12-15')
 assert.equal(y.partial,true)
 assert.equal(y.unique.length,new Set(cells.map(c=>c.index)).size)
 assert.ok(y.unique.length>0&&cells.every(c=>inside(c.lat,c.lng)))
})
test('public reference locations use matching villages, unknown locations use polygon',()=>{
 assert.equal(zones.length,13)
 for(const p of places)assert.ok(nameAt(p).endsWith('หมู่ '+p.moo))
 const z=zones[0]
 const point={lat:z.lat,lng:z.lng,at:Date.parse('2026-01-01T18:00Z'),satellite:'N20'}
 assert.equal(edgeKm(point,z.feature.geometry),0)
 assert.equal(uniqueSpots([point,point,{...point,lat:0}],'2026-01-02','2026-01-02').length,1)
})
