import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dailyCard,windowFor} from '../lib/hotspot/daily.ts'
const now=Date.parse('2026-12-16T00:00:00Z')
test('Bangkok morning window and fixed cutoff on retries',()=>{
 assert.equal(windowFor(now-1).due,false)
 assert.equal(windowFor(now).due,true)
 assert.equal(windowFor(now+3000000).start,now-86400000)
 assert.equal(windowFor(now+3600000).due,false)
})
test('daily counts unique in-bound observations only and separates team states',()=>{
 const p={event_key:'a',cells:['','','','18.22623','98.32635'],observed_at:new Date(now-86400000).toISOString(),village:'บ้านแม่หืด',origin:'NASA'}
 const card=dailyCard(now,[p,p,{...p,event_key:'b',village:null},{...p,event_key:'c',observed_at:new Date(now).toISOString()},{...p,event_key:'d',cells:['','','','18.15261','98.20786']},{...p,event_key:'e',origin:'MOCK'}],[{event_key:'sat:a',status:'accepted'}],{pm2_5:0,time:'2026-12-16T07:00'},true)
 assert.match(card.altText,/2 จุด.*0.0 µg/)
 assert.match(JSON.stringify(card),/รอตรวจแนวเขตหมู่บ้าน.*ยังไม่มีทีมรับในระบบ 1 · กำลังดำเนินการ 1/)
})
test('stale PM and unavailable registry cannot masquerade as zero',()=>{
 assert.match(dailyCard(now,null,null,{time:'2026-12-15T07:00',pm2_5:1},false).altText,/ข้อมูลไม่ครบ.*ไม่มีค่าล่าสุด/)
 assert.match(dailyCard(now,[],[],undefined,true).altText,/0 จุด/)
})
