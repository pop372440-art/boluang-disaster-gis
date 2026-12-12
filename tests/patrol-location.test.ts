import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {villageContexts} from '../lib/gis/area-context.ts'
import {locate,utm,targetOf,villageName} from '../lib/gis/patrol-location.ts'
const villages=villageContexts(JSON.parse(readFileSync('public/geojson/block.json','utf8')))
test('all 13 zone samples resolve to their own village',()=>{
 assert.equal(villages.length,13)
 for(const v of villages)assert.equal(locate(v,villages)?.name,v.name)
 assert.equal(villageName(locate({lat:18.147371,lng:98.348538},villages)!),'บ้านบ่อหลวง หมู่ 1')
})
test('outside and ambiguous locations are never assigned to the nearest village',()=>{
 assert.equal(locate({lat:18.15261,lng:98.20786},villages),null)
 assert.equal(locate(villages[0],[villages[0],villages[0]]),null)
})
test('zone 47N matches NOAA sample',()=>{
 assert.deepEqual(utm({lat:18.15261,lng:98.20786}),{x:'416212.25',y:'2007250.31'})
})
test('observations keep actual source fields and Thai time only',()=>{
 const row={latitude:18.147371,longitude:98.348538,acquiredAt:'2026-12-11T19:27:00Z',confidence:0,satellite:'N20'}
 assert.equal(targetOf(row,true)?.extra?.observed,'2026-12-12T02:27')
 assert.equal(targetOf(row,true)?.extra?.confidence,'0')
 assert.equal(targetOf(row,false)?.extra?.satellite,undefined)
 assert.equal(targetOf({},true),null)
})
