export const states={pending:'รอยืนยัน',checking:'กำลังตรวจสอบ',fighting:'กำลังควบคุมไฟ',controlled:'ควบคุมได้แล้ว',closed:'ปิดเหตุ',clear:'ไม่ใช่ไฟป่า'}
export const confirmed=(s:string)=>['fighting','controlled','closed'].includes(s)
export type XY=[number,number]
export type Input={key:string,at_time:string,kind:string,detail:string,lat:number,lng:number,photo_id?:string,estimate?:number|null,active?:boolean,team?:string}
export type Incident={id?:string,keys:string[],occurred_at:string,lat:number,lng:number,village:string,state:keyof typeof states,team:string,evidence:string,land:string,cause:string,rai:number|null,verified:boolean,shape:XY[]|null,revision:number,revised?:string,inputs:Input[],missing:string[],reviewer?:string}
export const day=(t=Date.now())=>new Date(t+25200000).toISOString().slice(0,10)
export function prior(d:string){
 const year=Number(d.slice(0,4))-1
 return year+(d.endsWith('-02-29')?'-02-28':d.slice(4))
}
export function area(points:XY[]){
 if(points.length<3||points.length>250)return null
 const [y,x]=points[0],scale=Math.cos(y*Math.PI/180)*111320
 const p=points.map(([lat,lng])=>[(lng-x)*scale,(lat-y)*110700])
 const cross=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
 let sum=0
 for(let i=0;i<p.length;i++){
  const a=p[i],b=p[(i+1)%p.length]
  sum+=a[0]*b[1]-a[1]*b[0]
  for(let j=i+2;j<p.length;j++){
   if(i===0&&j===p.length-1)continue
   const c=p[j],d=p[(j+1)%p.length]
   if(cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0)return null
  }
 }
 return Math.round(Math.abs(sum)/32)/100||null
}
export function summary(rows:Incident[]){
 const fires=rows.filter(r=>confirmed(r.state))
 const measured=fires.filter(r=>r.verified&&r.rai!==null)
 const sum=(items:Incident[])=>items.length?Math.round(items.reduce((n,r)=>n+Number(r.rai),0)*100)/100:null
 return {fires:fires.length,pending:rows.filter(r=>['pending','checking'].includes(r.state)).length,
 active:fires.filter(r=>r.state==='fighting').length,assigned:fires.filter(r=>r.team).length,
 rai:sum(measured),verified:measured.length,estimate:sum(fires.filter(r=>!r.verified&&r.rai!==null)),unknown:fires.filter(r=>r.rai===null).length,
 complete:fires.filter(r=>!r.missing.length).length}
}
