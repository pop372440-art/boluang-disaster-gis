import test from 'node:test'
import assert from 'node:assert/strict'
import {matchesGroup,patrolText,patrolCard,readFields} from '../lib/staff/patrol.ts'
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
test('optional satellite fields and paired UTM coordinates',()=>{
 const values:Record<string,string>={tambon:'บ่อหลวง',district:'ฮอด',province:'เชียงใหม่',region:'เหนือ'}
 const read=()=>readFields(k=>values[k]??'')
 assert.deepEqual(read(),values)
 values.x='123456'
 assert.throws(read)
 values.y='987654.4'
 assert.deepEqual(read(),values)
})
test('LINE cards include observations, with navigation for fire only',()=>{
 const p={id:'a',leader:'PRIVATE',team_size:3,area:'forest',result:'checked',obstacles:'none',lat:18.1234,lng:98.4321,occurred_at:'2026-12-11T02:00Z',fire_sent:null,village_sent:null,field_data:{satellite:'N20',hotspot:'D_45',x:'123456'}}
 for(const key of ['fire','village'] as const){
  const card=patrolCard(p,key),s=JSON.stringify(card)
  assert.equal(card.type,'flex')
  assert.ok(s.includes('D_45')&&s.includes('N20'))
  assert.ok(!s.includes('PRIVATE')&&!s.includes('123456'))
  assert.equal(s.includes('18.1234'),key==='fire')
 }
})

import {imageMessage,verifyImage} from '../lib/staff/patrol-image.ts'
test('LINE gets signed preview and full image URLs for the same patrol',()=>{
 const id='12345678-1234-4123-8123-123456789012'
 const now=Date.now()
 const m=imageMessage(id,'test',now)
 assert.equal(m.type,'image')
 for(const [size,url] of [['full',m.originalContentUrl],['preview',m.previewImageUrl]]){
  const params=new URL(url).searchParams
  assert.deepEqual(verifyImage(params,'test',now),{id,size})
  assert.equal(verifyImage(params,'wrong',now),null)
  assert.equal(verifyImage(params,'test',now+86400000),null)
  params.set('id',id.replace('1','2'))
  assert.equal(verifyImage(params,'test',now),null)
 }
})

test('patrol can report an unmapped area without guessing boundaries or obstacles',()=>{
 const field_data=readFields(k=>k==='source'?'ลาดตระเวน':'')
 assert.deepEqual(field_data,{source:'ลาดตระเวน'})
 const p={id:'b',leader:'team',area:'ลำห้วย',team_size:2,result:'ไม่พบเหตุ',obstacles:'',field_data,lat:18,lng:98,occurred_at:'2026-12-11T02:00Z',fire_sent:null,village_sent:null}
 for(const channel of ['fire','village'] as const){
  assert.doesNotMatch(patrolText(p,channel),/อุปสรรค|undefined/)
  assert.match(patrolText({...p,obstacles:'พื้นที่ลาดชัน'},channel),/พื้นที่ลาดชัน/)
 }
})
