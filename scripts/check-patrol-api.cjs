if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='draft/patrol-photo-review'){
 (async()=>{
 const key=process.env.SUPABASE_SECRET_KEY
 if(!key)throw Error()
 const headers={apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})}
 const res=await fetch('https://uvtjjhvvtaswzhwhowlj.supabase.co/rest/v1/fire_patrols?select=id,occurred_at,lat,lng,result,damage_rai&id=not.in.(41bb9f9a-98c1-4c16-8900-6a7e134f9a3a,ad0b9fc4-0c94-4dd2-8e90-69052fc1ce7b,22abc5e4-8b3e-497d-ae86-79a16668d6da,d34f2cc7-3986-4bbf-8d23-719294ce61dd,c14e6eec-2499-45cf-8d69-fad7cc422f35)&limit=1',{headers,redirect:'error'})
 console.log('Patrol REST HTTP',res.status)
 if(!res.ok||!Array.isArray(await res.json()))throw Error()
 const probe=await fetch('https://uvtjjhvvtaswzhwhowlj.supabase.co/rest/v1/rpc/patrol_backup_read',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({pid:null,reviewer:null,op:'registry',idx:-1,pos:0}),redirect:'error'})
 console.log('Patrol restricted RPC',probe.status)
 if(!probe.ok||await probe.json()!==null)throw Error()
 })().catch(()=>{console.error('Patrol API check failed');process.exitCode=1})
}