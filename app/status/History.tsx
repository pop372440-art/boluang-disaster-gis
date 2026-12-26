export type EventRow={time:string;title:string;team?:string;note?:string;internal?:string;photo?:string}
export function History({items}:{items:EventRow[]}){
 return <ol className="mt-3 space-y-3">{items.map((x,i)=><li key={i} className="rounded-xl border border-slate-200 bg-white p-3 text-slate-800 break-words">
 <div className="flex flex-wrap items-center justify-between gap-x-3">
 <h3 className="text-base font-semibold text-teal-800">{x.title}</h3>
 <time className="text-sm text-slate-600">{new Date(x.time).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'medium'})} น.</time></div>
 {x.team&&<p>{x.team}</p>}{x.note&&<p className="mt-1 whitespace-pre-wrap">{x.note}</p>}
 {x.internal&&<p className="mt-2 whitespace-pre-wrap rounded-lg bg-amber-50 p-3 text-amber-950">ภายใน · {x.internal}</p>}
 {x.photo&&<a href={x.photo} target="_blank" rel="noreferrer"><img loading="lazy" alt={'ภาพประกอบ '+x.title} className="mt-3 max-h-56 max-w-full rounded-xl object-contain" src={x.photo}/></a>}
 </li>)}</ol>
}
export function elapsed(start:string|null,end:string|null){
 if(!start||!end)return ''
 const n=Math.floor((Date.parse(end)-Date.parse(start))/1000)
 if(!(n>=0))return ''
 return 'ใช้เวลาตั้งแต่รับเรื่องถึงปิดงาน '+(n>=3600?Math.floor(n/3600)+' ชม. ':'')+Math.floor(n%3600/60)+' นาที '+n%60+' วินาที'
}