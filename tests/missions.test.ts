import test from 'node:test'
import assert from 'node:assert/strict'
import {targetOf} from '../lib/gis/patrol-location.ts'
import {eventKey,permission,nearby,outcome} from '../lib/staff/missions.ts'
import {toForm} from '../app/patrol/storage.ts'
const point={latitude:18.147371,longitude:98.348538,satellite:'N21',acquiredAt:'2026-12-12T07:01:00Z',id:'case-1'}
const t=targetOf(point,true)!
test('shared satellite and citizen keys do not collide',()=>{
 assert.equal(eventKey(t),'sat:NOAA-21|2026-12-12T14:01|18.14737|98.34854')
 assert.equal(eventKey(t),eventKey(targetOf({...point,satellite:'NOAA-21'},true)!))
 assert.equal(eventKey(targetOf(point,false)!),'citizen:case-1')
})
test('map bands enforce coordination and read-only outer zones',()=>{
 assert.equal(permission(t,false),'allow')
 assert.equal(permission({...t,lat:18.26055,lng:98.46},false),'coordinate')
 assert.equal(permission({...t,lat:18.26055,lng:98.46},true),'allow')
 assert.equal(permission({...t,lat:18.26055,lng:98.47604},true),'view')
 assert.equal(permission({...t,lat:18.43931,lng:98.3826},true),'view')
})
test('nearby patrol warnings respect distance in metres',()=>{
 assert.ok(nearby(18,98,18.0007,98)<100)
 assert.ok(nearby(18,98,18,98.001)>100)
})
test('mission results separate confirmed fire from observations',()=>{
 assert.equal(outcome('ไม่พบเหตุ'),'clear')
 assert.equal(outcome('พบกลุ่มควัน'),'checking')
 assert.equal(outcome('พบไฟป่า'),'fighting')
 assert.equal(outcome('ควบคุมเพลิงได้แล้ว'),'done')
 assert.equal(outcome('เสร็จสิ้นการตรวจ'),'done')
})
test('local queue preserves photo, owner, submission and mission on retries',()=>{
 const j={id:'abc',uid:'user',created:Date.now(),target:t,queued:true,values:{mission:'m1'},photo:new Blob(['abc'])}
 for(let i=0;i<2;i++){
  const f=toForm(j)
  assert.equal(f.get('submission'),'abc')
  assert.equal(f.get('account'),'user')
  assert.equal(f.get('mission'),'m1')
  assert.equal((f.get('photo') as Blob).size,3)
 }
})
