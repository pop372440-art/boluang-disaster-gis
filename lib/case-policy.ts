export type Actor={role:string;unit:string;coordinator:boolean;deputy:boolean}
export function rights(a:Actor,owner:string,submittedBy?:string,uid?:string){
 const head=a.role==='approver'
 const global=head&&!a.unit
 const lead=!!owner&&(global||owner===a.unit)
 const manage=a.role==='executive'||global||(head&&a.coordinator)
 return {
  route:manage,
  direct:manage||(head&&lead),
  work:lead&&(head||a.role==='operator'),
  review:lead&&(head||(a.role==='operator'&&!!a.unit&&a.deputy))&&!!submittedBy&&!!uid&&submittedBy!==uid
 }
}
export function inTerm(from:string|null,until:string|null,at=Date.now()){
 return !!from&&!!until&&Date.parse(from)<=at&&at<Date.parse(until)
}
