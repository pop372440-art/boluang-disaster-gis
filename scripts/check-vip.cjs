if(process.env.VERCEL_ENV==='preview') (async()=>{
const e=process.env,key=e.SUPABASE_SECRET_KEY,token=e.LINE_CHANNEL_ACCESS_TOKEN
if(!token||!key){console.log('VIP missing config',!!token,!!key);return}
const r=await fetch('https://uvtjjhvvtaswzhwhowlj.supabase.co/rest/v1/line_group_destinations?active=eq.true&select=audience,routing_scope,line_target_id',{headers:{apikey:key},redirect:'error'})
for(const d of await r.json()){
if(!/^C[a-f0-9]{32}$/i.test(d.line_target_id))continue
const v=await fetch('https://api.line.me/v2/bot/group/'+d.line_target_id+'/summary',{headers:{Authorization:'Bearer '+token},redirect:'error'})
const name=(await v.json()).groupName||''
console.log('VIP result',d.audience,d.routing_scope,v.status,/^VIP\s*เทศบาลตำบลบ่อหลวง/i.test(name),/vip/i.test(name))
}
})().catch(()=>console.log('VIP unavailable'))