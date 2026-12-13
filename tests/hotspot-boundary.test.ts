import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assessment,classify,addressParts} from '../lib/hotspot/boundary.ts'
import {villageContexts} from '../lib/gis/area-context.ts'
import {mayNotify,record,fromFeed,maxAge} from '../lib/hotspot/record.ts'
import {allowSatelliteEvidence} from '../lib/environment/line-messaging.ts'
import {message} from '../lib/hotspot/notify.ts'
const zones=villageContexts(JSON.parse(readFileSync('public/geojson/block.json','utf8')))
const now=Date.parse('2026-12-12T07:01:00Z')
function point(latitude:number,longitude:number,age=0){
 return record(fromFeed({latitude,longitude,satellite:'N21',acquiredAt:new Date(now).toISOString()}),zones,now+age)
}
test('outside thresholds include 5 and 10 km, in-boundary takes precedence',()=>{
 assert.deepEqual([classify(true,9),classify(false,5),classify(false,5.001),classify(false,10),classify(false,10.001)],[0,1,2,2,3])
 const area=assessment(18.26055,98.47604)
 assert.equal(area.index,2)
 assert.equal(area.km.toFixed(2),'5.16')
 assert.throws(()=>assessment(NaN,98))
})
test('only one recipient per point, and stale or distant points stay silent',()=>{
 const inside=point(18.147371,98.348538)
 assert.ok(inside.eligible&&!inside.staff_watch)
 const watch=point(18.26055,98.46)
 assert.ok(!watch.staff_watch&&!watch.eligible)
 const valid={...inside,id:'in',origin:'NASA',sent_at:null}
 assert.ok(mayNotify(valid,now))
 assert.equal(message(valid).contents.footer.contents.length,4)
 for(const item of [watch,point(18.15261,98.20786),point(18.26055,98.47604)]){
  const legacy={...item,id:'old',origin:'NASA',sent_at:null,staff_watch:true}
  assert.ok(!mayNotify(legacy,now))
  assert.ok(!mayNotify({...legacy,eligible:true,staff_watch:false},now))
  assert.throws(()=>message(legacy))
 }
 for(const r of [point(18.26055,98.47604),point(18.26055,98.46,maxAge+1),point(18.147371,98.348538,maxAge+1),point(18.15679,97.94749)]){
  assert.ok(!r.eligible&&!r.staff_watch)
 }
})
test('address order uses named fields and leaves missing levels blank',()=>{
 assert.deepEqual(addressParts({state:'จังหวัดเชียงใหม่',county:'อำเภอจอมทอง',subdistrict:'ตำบลบ้านแปะ'}),{province:'เชียงใหม่',district:'จอมทอง',tambon:'บ้านแปะ'})
 assert.equal(addressParts({state:'เชียงใหม่'}).tambon,'')
})

test('regional LINE queues fail closed without affecting PM or citizen reports',()=>{
 const inside={latitude:18.147371,longitude:98.348538}
 const outside={latitude:18.26055,longitude:98.46}
 assert.ok(allowSatelliteEvidence('satellite',{hotspotScope:'boluang',hotspots:[inside]}))
 assert.ok(!allowSatelliteEvidence('satellite',{hotspotScope:'boluang',hotspots:[inside,outside]}))
 assert.ok(!allowSatelliteEvidence('satellite',{hotspots:[inside]}))
 assert.ok(allowSatelliteEvidence('model',{hotspotCount:0,hotspots:[]}))
 assert.ok(allowSatelliteEvidence('citizen_report',{}))
})
