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
 assert.match(card.altText,/ยังไม่มีทีมรับในระบบ 1 · กำลังดำเนินการ 1/)
 assert.ok(card.contents.hero?.url.endsWith('day=2026-12-16'))
 assert.match(JSON.stringify(card),/รอตรวจแนวเขตหมู่บ้าน/)
})
test('stale PM and unavailable registry cannot masquerade as zero',()=>{
 assert.match(dailyCard(now,null,null,{time:'2026-12-15T07:00',pm2_5:1},false).altText,/ข้อมูลไม่ครบ.*ไม่มีค่าล่าสุด/)
 assert.match(dailyCard(now,[],[],undefined,true).altText,/0 จุด/)
})
test('quiet day omits pins and team controls, high modeled mean shows advisory',()=>{
 const card=dailyCard(now,[],[],undefined,true,{month:2,previous:4,season:9,year:2026},38)
 assert.ok(card.contents.hero.url.endsWith('day=2026-12-16'))
 assert.match(JSON.stringify(card),/ไม่พบจุดความร้อน.*เปิดแผนที่ GIS/)
 assert.doesNotMatch(JSON.stringify(card),/format=|รับภารกิจ/)
 assert.match(JSON.stringify(card),/เริ่มมีผลกระทบต่อสุขภาพ.*ลดลง 2 จุด/)
 assert.doesNotMatch(JSON.stringify(card),/เปิดระบบลาดตระเวน/)
})
test('compact PM panel labels only the 24h model average and links to air details',()=>{
 const brief=(mean:number|null)=>dailyCard(now,[],[],{pm2_5:88,time:'2026-12-16T06:00'},true,undefined,mean)
 const output=JSON.stringify(brief(9.8))
 assert.match(output,/kind=fire.*kind=air.*ฝุ่น PM2.5.*88.0 µg.*06:00.*เฉลี่ย 24 ชม.*9.8.*ดีมาก/)
 assert.match(output,/center\/environment/)
 assert.doesNotMatch(output,/sender|TEST|ไม่พบจุดใหม่|มีผลกระทบ/)
 for(const n of [null,NaN,-1]){
  const partial=JSON.stringify(brief(n))
  assert.match(partial,/เฉลี่ย 24 ชม. ข้อมูลไม่ครบ/)
  assert.doesNotMatch(partial,/ดีมาก|มีผลกระทบ|NaN/)
 }
})
test('daily brief uses distinct PNG symbols with readable labels instead of device emoji',async()=>{
 const {GET}=await import('../app/api/fire/symbol/route.ts')
 const body=JSON.stringify(dailyCard(now,[],[],undefined,true).contents.body)
 assert.doesNotMatch(body,/📍|💨/)
 for(const kind of ['fire','air']){
  const url='https://boluang-disaster-gis.vercel.app/api/fire/symbol?kind='+kind
  assert.ok(body.includes(url))
  const response=await GET(new Request(url))
  assert.equal(response.headers.get('Content-Type'),'image/png')
  const bytes=new DataView(await response.arrayBuffer())
  assert.equal(bytes.getUint32(0),0x89504e47)
  assert.equal(bytes.getUint32(16),144)
  assert.equal(bytes.getUint32(20),144)
 }
 assert.equal((await GET(new Request('https://example.com/?kind=invalid'))).status,404)
})
test('daily map persists when incomplete, with no false all-clear',()=>{
 const card=dailyCard(now,null,null,undefined,false)
 assert.ok(card.contents.hero.url)
 assert.doesNotMatch(JSON.stringify(card),/ไม่พบจุดความร้อน|0 จุด/)
})
test('multiple points link to the daily list and both grouped downloads',async()=>{
 const p={event_key:'a',cells:['A','2026-12-15','15:00','18.22623','98.32635','','','N20','','','','','A&B'],observed_at:new Date(now-3600000).toISOString(),village:null,origin:'NASA'}
 const rows=[p,{...p,event_key:'b',cells:p.cells.map((v,i)=>i===0?'B':v)}]
 const footer=JSON.stringify(dailyCard(now,rows,[],undefined,true).contents.footer)
 for(const f of ['xlsx','kml','maps','patrol'])assert.ok(footer.includes('day=2026-12-16&format='+f))
 const {dailyKml,workbook}=await import('../lib/hotspot/files.ts')
 const {unzipSync,strFromU8}=await import('fflate')
 const kml=dailyKml(rows.map(r=>r.cells))
 assert.equal(kml.match(/<\/Placemark>/g)?.length,2)
 assert.match(kml,/A&amp;B/)
 const sheet=unzipSync(workbook(p.cells,[rows[1].cells]))
 assert.equal(strFromU8(sheet['xl/worksheets/sheet1.xml']).match(/<row /g)?.length,3)
})
