import test from 'node:test'
import assert from 'node:assert/strict'
import {area,day,prior,summary,type Incident} from '../lib/fire/model.ts'
test('Bangkok date boundaries and leap day comparison',()=>{
 assert.equal(day(Date.parse('2026-12-14T17:00:00Z')),'2026-12-15')
 assert.equal(prior('2024-02-29'),'2023-02-28')
})
test('unconfirmed, unknown damage, estimates and verified zero remain distinct',()=>{
 const row={state:'closed',missing:['ภาพ'],rai:null} as Incident
 const s=summary([row,{...row,state:'clear'},{...row,state:'pending'},{...row,rai:2},{...row,verified:true,rai:0}])
 assert.deepEqual([s.fires,s.pending,s.unknown,s.estimate,s.rai],[3,1,1,2,0])
 assert.equal(summary([row]).rai,null)
})
test('area in rai rejects crossing boundaries',()=>{
 assert.equal(area([[0,0],[0,40/111320],[40/110700,40/111320],[40/110700,0]]),1)
 assert.equal(area([[0,0],[1,1],[0,1],[1,0]]),null)
})
