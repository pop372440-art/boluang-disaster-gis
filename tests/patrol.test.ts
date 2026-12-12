import test from 'node:test'
import assert from 'node:assert/strict'
import {matchesGroup,patrolText} from '../lib/staff/patrol.ts'
test('strict LINE group selection',()=>{
 assert.ok(matchesGroup('🔥สิงห์ไฟบ่อหลวง🔥','fire'))
 assert.ok(matchesGroup('กน.ผญบ.ตำบลบ่อหลวง','village'))
 assert.ok(matchesGroup('กน. ผญบ. ตำบลบ่อหลวง','village'))
 for(const other of ['กำนัน ผู้ใหญ่บ้าน','กน.ผญบ.ตำบลบ่อหลวง (91)','กน.ผญบ.ตำบลบ่อสลี','สิงห์ไฟบ่อหลวง']) assert.ok(!matchesGroup(other,'village'))
 assert.ok(!matchesGroup('กำนันผู้ใหญ่บ้าน','fire'))
 assert.ok(!matchesGroup('ทดสอบสิงห์ไฟบ่อหลวง','fire'))
})
test('separate patrol report audiences',()=>{
 const p={id:'a',leader:'PRIVATE',team_size:3,area:'forest',result:'checked',obstacles:'none',lat:18.1234,lng:98.4321,occurred_at:'2026-12-11T02:00Z',fire_sent:null,village_sent:null}
 const a=patrolText(p,'fire'),b=patrolText(p,'village')
 assert.equal(a.split('\n')[0],'เรียน ผู้อำนวยการศูนย์')
 assert.equal(b.split('\n')[0],'รายงาน')
 assert.ok(!b.includes('18.1234')&&a.includes('18.1234'))
 assert.ok(!(a+b).includes('PRIVATE'))
})
