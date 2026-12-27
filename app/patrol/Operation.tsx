import {methods,drone,type Op} from '@/lib/staff/operation'
export default function Operation({o,change,source,gps}:{o:Op;change:(o:Op)=>void;source:string;gps:boolean}){
 const set=(v:Partial<Op>)=>change({...o,...v})
 const flight=o.ways.includes('โดรน')
 return <fieldset className="space-y-3 rounded-xl border border-teal-200 bg-teal-50 p-3">
 <legend className="font-bold text-teal-950">วิธีปฏิบัติงาน · เลือกได้หลายข้อ</legend>
 <input type="hidden" name="operation" value={JSON.stringify(o)}/>
 <div className="grid grid-cols-3 gap-2">{methods.map(x=>{
 const on=o.ways.includes(x)
 return <button type="button" key={x} className="field-choice min-h-11" aria-pressed={on} disabled={x==='โดรน'&&source===drone} onClick={()=>set({ways:on?o.ways.filter(y=>x!==y):[...o.ways,x],confirmed:false})}>{on?'✓ ':''}{x}</button>
 })}</div>
 {flight&&<><p>หนึ่งรายงานต่อเที่ยวบิน · ปักหมุดเป้าหมายบนแผนที่ แยกจากจุดปล่อย</p>
 <div className="grid grid-cols-2 gap-2"><label>เริ่มบิน (ไทย)<input required type="time" value={o.start} onChange={e=>set({start:e.target.value})}/></label>
 <label>เวลาบิน (นาที)<input required type="number" min="1" max="1440" value={o.minutes} onChange={e=>set({minutes:e.target.value})}/></label></div>
 <label>จุดปล่อย (ถ้ามี)<input placeholder="ละติจูด,ลองจิจูด" value={o.launch} onChange={e=>set({launch:e.target.value})}/></label>
 <label>ทีมภาคพื้นดิน<select required value={o.ground} onChange={e=>set({ground:e.target.value})}><option value="">เลือกสถานะ</option><option>ประสานแล้ว</option><option>ยังไม่ได้ประสาน</option></select></label>
 {gps?<p role="alert">กรุณาแตะแผนที่ใหม่แทน GPS เครื่อง</p>:<label><input type="checkbox" required checked={o.confirmed} onChange={e=>set({confirmed:e.target.checked})}/> ยืนยันหมุดเป็นเป้าหมายที่สำรวจ</label>}</>}
 <label>รหัสเหตุร่วม (ถ้ามี)<input placeholder="เช่น BL-25691227-01" maxLength={43} value={o.code} onChange={e=>set({code:e.target.value.trim().toUpperCase()})}/></label>
 <p className="text-sm">ใช้รหัส BL- เดียวกันทุกทีมสำหรับเหตุเดียวกัน เว้นว่างเมื่อไม่มีเหตุ</p>
 </fieldset>
}
