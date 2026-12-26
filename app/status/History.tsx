export type EventRow={time:string;title:string;team?:string;note?:string;internal?:string;photo?:string}
export function History({items}:{items:EventRow[]}){
 return <ol className="mt-4 border-l-2 border-teal-500 pl-5">{items.map((x,i)=><li key={i} className="relative mb-5 break-words">
 <span className="absolute -left-[29px] top-1 h-4 w-4 rounded-full border-2 border-white bg-teal-600"/>
 <h3 className="text-lg font-bold">{x.title}</h3>
 <time className="block text-base opacity-90">{new Date(x.time).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'medium'})} น.</time>
 {x.team&&<p>{x.team}</p>}{x.note&&<p className="mt-1 whitespace-pre-wrap">{x.note}</p>}
 {x.internal&&<p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-800 p-3 text-amber-100">ภายใน · {x.internal}</p>}
 {x.photo&&<a href={x.photo} target="_blank" rel="noreferrer"><img loading="lazy" alt={'ภาพประกอบ '+x.title} className="mt-3 max-h-80 rounded-xl object-contain" src={x.photo}/></a>}
 </li>)}</ol>
}
export function elapsed(start:string|null,end:string|null){
 if(!start||!end)return ''
 const n=Math.floor((Date.parse(end)-Date.parse(start))/1000)
 if(!(n>=0))return ''
 return 'ใช้เวลาตั้งแต่รับเรื่องถึงปิดงาน '+(n>=3600?Math.floor(n/3600)+' ชม. ':'')+Math.floor(n%3600/60)+' นาที '+n%60+' วินาที'
}