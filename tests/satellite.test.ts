import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {villageContexts} from '../lib/gis/area-context.ts'
import {record,fromFeed,headers,maxAge,excelTime,excelDate} from '../lib/hotspot/record.ts'
import {message} from '../lib/hotspot/notify.ts'
import {workbook,kml} from '../lib/hotspot/files.ts'
import {unzipSync,strFromU8} from 'fflate'
const zones=villageContexts(JSON.parse(readFileSync('public/geojson/block.json','utf8')))
const now=Date.parse('2026-12-10T19:27:00Z')
const row=fromFeed({acquiredAt:new Date(now).toISOString(),latitude:18.147371,longitude:98.348538,satellite:'N20',confidence:'nominal'})
test('Thai time, decimals in the NOAA worksheet and local coverage',()=>{
 assert.equal(excelTime('2.27'),'02:27')
 assert.equal(excelTime('2.3'),'02:30')
 assert.equal(excelDate('46367'),'2026-12-11')
 const r=record(row,zones,now)
 assert.equal(r.cells.length,20)
 assert.equal(r.cells[2],'02:27')
 assert.equal(r.village,'บ้านบ่อหลวง หมู่ 1')
 assert.ok(r.eligible)
 assert.equal(record(row,zones,now+maxAge+1).eligible,false)
 const outside=[...row];outside[3]='18.15261';outside[4]='98.20786'
 assert.equal(record(outside,zones,now).eligible,false)
 assert.throws(()=>record(row,zones,now-1000))
})
test('same satellite aliases and place/time yield one key',()=>{
 const r=[...row];r[7]='NOAA-20';r[0]='D_45'
 assert.equal(record(row,zones,now).event_key,record(r,zones,now).event_key)
 r[5]='123';assert.throws(()=>record(r,zones,now))
})
test('safe Excel, KML and unconfirmed Flex with 4 links',()=>{
 const r=record(row,zones,now)
 r.cells[12]='=<test>&'
 const xml=strFromU8(unzipSync(workbook(r.cells))['xl/worksheets/sheet1.xml'])
 assert.ok(headers.every(h=>xml.includes(h)))
 assert.ok(!xml.includes('<f>')&&xml.includes('=&lt;test&gt;&amp;'))
 assert.match(kml(r.cells),/98.348538,18.147371,0/)
 const m=message({...r,id:'a',origin:'NASA',sent_at:null})
 assert.equal(m.contents.footer.contents.length,4)
 assert.match(JSON.stringify(m),/ยังไม่ยืนยันว่าเกิดไฟป่า/)
})

test('LINE keeps one reference across detection, Patrol and claim',async()=>{
 const {accepted}=await import('../lib/hotspot/notify.ts')
 const {feedTarget,incidentCode}=await import('../lib/hotspot/record.ts')
 const p={...record(row,zones,now),id:'8050afa4-3d62-426f-b06b-c7451cf7aa74',origin:'NASA',sent_at:null}
 p.cells[17]='n'
 const m=message(p,[{name:'ป่าขุนแม่ลาย',agency:'กรมป่าไม้',kind:'reserve'}],now)
 const code=incidentCode(p)
 assert.equal(m.contents.footer.contents[0].action.uri.endsWith('/patrol?hotspot='+p.id),true)
 assert.ok(m.contents.hero.url.endsWith(p.id))
 assert.equal(feedTarget(p).incidentCode,code)
 assert.ok(accepted(p,'ชุด 1',p.observed_at).text.includes(code))
 const body=JSON.stringify(m)
 for(const value of [code,'ป่าขุนแม่ลาย','กรมป่าไม้','ความเชื่อมั่น ปกติ','UTM 47N'])assert.ok(body.includes(value))
 assert.ok(Buffer.byteLength(body)<12000)
 assert.ok(JSON.stringify(message(p)).includes('รอตรวจสอบข้อมูลป่า'))
})

test('Patrol preserves the report reference without changing the satellite key',async()=>{
 const {targetOf}=await import('../lib/gis/patrol-location.ts')
 const {eventKey}=await import('../lib/staff/missions.ts')
 const {feedTarget,incidentCode}=await import('../lib/hotspot/record.ts')
 const p={...record(row,zones,now),id:'8050afa4-3d62-426f-b06b-c7451cf7aa74',origin:'NASA',sent_at:null}
 const target=targetOf(feedTarget(p),true)!
 assert.equal(target.extra?.reference,incidentCode(p))
 assert.equal(eventKey(target),'sat:'+p.event_key)
})
