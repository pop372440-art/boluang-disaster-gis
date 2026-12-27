type Row = {current?:Record<string,number>,hourly?:{time:number[],pm2_5:number[]}}
const mean = (values:number[]) => values.reduce((a,b)=>a+b,0)/values.length
export function weather(rows:Row[], now:number) {
  if (!Array.isArray(rows)||rows.length!==13) return null
  const samples=rows.map(r=>r.current)
  if(samples.some(r=>!r || ![r.time,r.temperature_2m,r.weather_code,r.relative_humidity_2m,r.wind_speed_10m,r.precipitation].every(Number.isFinite) || r.time*1000>now || now-r.time*1000>3600000)) return null
  const values=(key:string)=>samples.map(r=>r![key])
  const codes=values('weather_code')
  const frequency=(x:number)=>codes.filter(c=>c===x).length
  return {temp:Math.round(mean(values('temperature_2m'))),code:[...codes].sort((a,b)=>frequency(b)-frequency(a))[0],
    time:Math.min(...values('time'))*1000,wind:mean(values('wind_speed_10m')).toFixed(1),
    humidity:Math.round(mean(values('relative_humidity_2m'))),rain:mean(values('precipitation')).toFixed(1)}
}
export function dust(rows:Row[],now:number){
  if(!Array.isArray(rows)||rows.length!==13)return null
  const end=Math.floor(now/3600000)*3600
  const series=Array.from({length:24},(_,i)=>{
    const time=end-(24-i)*3600
    const values=rows.map(r=>r.hourly?.pm2_5?.[r.hourly.time.indexOf(time)??-1])
    return {time:time*1000,value:values.every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0)?mean(values as number[]):NaN}
  })
  if(series.some(x=>!Number.isFinite(x.value)))return null
  const avg=Number(mean(series.map(x=>x.value)).toFixed(1))
  return {series,avg,end:end*1000,level:avg>75?'มีผลกระทบต่อสุขภาพ':avg>37.5?'เริ่มมีผลกระทบต่อสุขภาพ':avg>25?'ปานกลาง':avg>15?'ดี':'ดีมาก'}
}
type Point={latitude:number,longitude:number,acquiredAt:string,dedupeKey:string,reference?:boolean,sample?:boolean}
export function localCount(points:Point[],at:number,inside:(lat:number,lng:number)=>boolean){
  if(!Array.isArray(points)||points.length>=200||!Number.isFinite(at))return null
  const seen=new Set<string>()
  for(const p of points){
    if(p.reference||p.sample)continue
    const t=Date.parse(p.acquiredAt)
    if(!Number.isFinite(t)||!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||!p.dedupeKey)return null
    if(t>at-86400000&&t<=at&&inside(p.latitude,p.longitude))seen.add(p.dedupeKey)
  }
  return seen.size
}
