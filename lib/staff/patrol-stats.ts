export type Row={time:string,lat:number,lng:number,source:string,ways:string[],ground:string,minutes:number,start:string,event:string,result:string,damage:number|null}
export function summarize(rows:Row[]){
 const flights=rows.filter(x=>x.ways.includes('โดรน'))
 const events=new Map<string,Row[]>()
 for(const r of rows)if(r.event)events.set(r.event,[...(events.get(r.event)||[]),r])
 const all=[...events.values()]
 const fire=(r:Row)=>r.result==='พบไฟป่า'
 const fires=all.filter(g=>g.some(fire))
 const damage=fires.map(g=>[...new Set(g.filter(fire).map(r=>r.damage).filter(n=>n!==null))])
 const sat=all.filter(g=>g.some(r=>r.source==='ดาวเทียม'))
 const first=(g:Row[],s:string)=>g.filter(r=>r.source===s&&fire(r)).map(r=>r.time).sort()[0]
 const comparable=all.filter(g=>first(g,'โดรนลาดตระเวน')&&first(g,'ประชาชนแจ้งเหตุ'))
 return {
 'ภารกิจ':rows.length,'ไม่พบเหตุ (ครั้ง)':rows.filter(x=>x.result==='ไม่พบเหตุ').length,
 'พบไฟ (ครั้ง)':rows.filter(fire).length,'พบควัน (ครั้ง)':rows.filter(x=>x.result==='พบกลุ่มควัน').length,
 'เหตุไฟที่มีรหัส':fires.length,'พบไฟขาดรหัส (ครั้ง)':rows.filter(r=>fire(r)&&!r.event).length,
 'เสียหายที่รวมได้ (ไร่)':Number(damage.reduce((n,d)=>n+(d.length===1?Number(d[0]):0),0).toFixed(4)),
 'เหตุรอตรวจยอด':damage.filter(d=>d.length!==1).length,
 'เที่ยวบิน':flights.length,'เวลาบิน (นาที)':flights.reduce((n,r)=>n+r.minutes,0),
 'เที่ยวที่ประสานภาคพื้น':flights.filter(r=>r.ground==='ประสานแล้ว').length,
 'ภาคพื้นร่วมตรวจ (เหตุ)':all.filter(g=>g.some(r=>r.minutes)&&g.some(r=>r.ways.some(w=>w!=='โดรน'))).length,
 'ดาวเทียมพบไฟ / รหัสทั้งหมด':sat.filter(g=>g.some(fire)).length+' / '+sat.length,
 'โดรนก่อนประชาชน / เทียบได้':comparable.filter(g=>first(g,'โดรนลาดตระเวน')<first(g,'ประชาชนแจ้งเหตุ')).length+' / '+comparable.length
 }
}
