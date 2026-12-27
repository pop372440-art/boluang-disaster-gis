import {rights,inTerm} from '../lib/case-policy.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
const actor={unit:'A',role:'operator',coordinator:false,deputy:false}
test('officer works only in lead department',()=>{
 assert.ok(rights(actor,'A').work)
 assert.ok(!rights(actor,'B').work&&!rights(actor,'A','other','me').review)
})
test('executive directs but cannot submit or approve',()=>{
 const r=rights({...actor,role:'executive'},'B','other','me')
 assert.ok(r.direct&&r.route&&!r.work&&!r.review)
})
test('technical and observer accounts cannot advance real work',()=>{
 for(const role of ['admin','viewer'])assert.ok(!Object.values(rights({...actor,role},'A','other','me')).some(Boolean))
})
test('central coordinator routes across departments but approves own unit only and never self',()=>{
 const a={...actor,role:'approver',coordinator:true}
 assert.ok(rights(a,'B').route&&!rights(a,'B','other','me').review)
 assert.ok(!rights(a,'A','me','me').review&&rights(a,'A','other','me').review)
})
test('temporary delegation excludes expiry and self',()=>{
 assert.ok(inTerm('2026-01-01','2026-01-02',Date.parse('2026-01-01')))
 assert.ok(!inTerm('2026-01-01','2026-01-02',Date.parse('2026-01-02')))
 assert.ok(!rights({...actor,deputy:true},'A','me','me').review)
})
