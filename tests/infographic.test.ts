import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dailyCard} from '../lib/hotspot/daily.ts'
import {bulletin} from '../lib/hotspot/bulletin.ts'
import {infographic} from '../lib/hotspot/infographic.ts'
import sharp from 'sharp'
const now=Date.parse('2026-12-19T00:00:00Z')
test('one LINE batch preserves the original card, cutoff, and zero readings',async()=>{
 const card=dailyCard(now,[],[],{time:'2026-12-19T06:00',pm2_5:0},true,{month:0,previous:1,year:2026,season:null},0)
 const report=bulletin('2026-12-19',card)
 assert.deepEqual(report.messages.map(m=>m.type),['text','image','flex'])
 assert.equal(report.messages[2],card)
 assert.equal(report.count,'0 จุด')
 assert.equal(report.mean,'0.0')
 assert.equal(report.month,'0')
 assert.equal(report.last,'1')
 const image=await infographic(report,[],true)
 assert.equal((await sharp(image).metadata()).width,600)
 assert.ok(image.length<1000000)
})
test('incomplete data has no all clear message',()=>{
 const report=bulletin('2026-12-19',dailyCard(now,null,null,undefined,false))
 assert.doesNotMatch(JSON.stringify(report.messages[0]),/0 จุด|ไม่พบจุดใหม่/)
 assert.equal(report.mean,undefined)
})
import {rankings} from '../lib/hotspot/bulletin.ts'
test('month ranking respects boundary, cutoff and stored total',()=>{
 const p={lat:18.22623,lng:98.32635,at:now-1}
 const points=[p,p,{...p,at:now},{...p,lng:99}]
 assert.deepEqual(rankings(points,now,1),[['บ้านแม่หืด หมู่ 13',1]])
 assert.deepEqual(rankings(points,now,2),[])
})
test('local detections retain GIS, PM, executive and operational actions, outside points stay excluded',()=>{
 const p={event_key:'a',cells:['','','','18.22623','98.32635'],observed_at:new Date(now-3600000).toISOString(),village:'บ้านแม่หืด',origin:'NASA FIRMS'}
 const outside={...p,event_key:'outside',cells:['','','','18.15261','98.20786']}
 for(const rows of [[],[outside],[p],[p,{...p,event_key:'b'}]]){
  const card=JSON.stringify(dailyCard(now,rows,[],undefined,true))
  for(const target of ['/?layer=hotspot','/center/executive','/center/environment'])assert.ok(card.includes(target))
  for(const format of ['maps','patrol','xlsx','kml'])assert.equal(card.includes('&format='+format),rows.includes(p))
 }
})
