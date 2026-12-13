import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fieldVillages,fieldVillage} from '../lib/gis/field-villages.ts'
test('Report and Patrol resolve the same 13 village interiors without guessing a default',()=>{
 assert.equal(fieldVillages.length,13)
 for(const v of fieldVillages)assert.equal(fieldVillage(v)?.id,v.id)
 assert.equal(fieldVillage(null),null)
 assert.equal(fieldVillage({lat:18.15261,lng:98.20786}),null)
 assert.equal(fieldVillage({lat:18.147371,lng:98.348538})?.name,'บ้านบ่อหลวง')
})
