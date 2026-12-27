export type Actor={role:string;unit:string;coordinator:boolean;deputy:boolean}
export function covers(a:Actor,owner:string){
 return !!a.unit && (a.unit===owner ||
  (a.role==='approver' && a.unit==='สำนักปลัดเทศบาล' && owner==='งานป้องกันฯ'))
}
export function rights(a:Actor,owner:string,submittedBy?:string,uid?:string){
 const head=a.role==='approver'
 const executive=a.role==='executive'
 const lead=covers(a,owner)
 const manage=executive||(head&&!!a.unit&&a.coordinator)
 const reviewer=executive||(lead&&(head||(a.role==='operator'&&a.deputy)))
 return {
  route:manage,
  direct:manage||(head&&lead),
  assign:executive||(head&&lead),
  work:lead&&(head||a.role==='operator'),
  review:!!owner&&reviewer&&!!submittedBy&&!!uid&&submittedBy!==uid
 }
}
export function inTerm(from:string|null,until:string|null,at=Date.now()){
 return !!from&&!!until&&Date.parse(from)<=at&&at<Date.parse(until)
}
