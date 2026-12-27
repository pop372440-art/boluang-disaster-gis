import {rights,inTerm} from '../lib/case-policy.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
const actor={unit:'A',role:'operator',coordinator:false,deputy:false}
test('officer works only in lead department',()=>{
 assert.ok(rights(actor,'A').work)
 assert.ok(!rights(actor,'B').work&&!rights(actor,'A','other','me').review)
})
test('executive directs but can review across units but cannot submit',()=>{
 const r=rights({...actor,role:'executive'},'B','other','me')
 assert.ok(r.direct&&r.route&&!r.work&&r.review&&r.assign)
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
test('only office head inherits rescue, never the reverse',()=>{
 const office={...actor,unit:'สำนักปลัดเทศบาล'}
 const head={...office,role:'approver'}
 const rescue='งานป้องกันฯ'
 assert.ok(rights(head,rescue,'other','me').review&&rights(head,rescue).assign)
 assert.ok(!rights(office,rescue).work&&!rights({...office,deputy:true},rescue,'other','me').review)
 assert.ok(!rights({...head,unit:rescue},office.unit,'other','me').review)
 assert.ok(!rights(head,'กองช่าง','other','me').review)
})
test('missing department grants no head powers, executive cannot review self',()=>{
 assert.ok(!Object.values(rights({...actor,role:'approver',unit:''},'A','other','me')).some(Boolean))
 assert.ok(!rights({...actor,role:'executive'},'A','me','me').review)
})
