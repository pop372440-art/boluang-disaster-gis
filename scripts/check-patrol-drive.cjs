if(process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='draft/patrol-photo-review') {
(async()=>{const c=require("node:crypto"),e=process.env;
const nonce=c.randomBytes(16).toString("hex"),body=JSON.stringify({op:"registry",nonce,ts:Date.now()});
if(!e.PATROL_GAS_KEY||!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(e.PATROL_GAS_URL))throw Error();
const mac=c.createHmac("sha256",e.PATROL_GAS_KEY).update(body).digest("base64");
let r=await fetch(e.PATROL_GAS_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({body,mac}),redirect:"manual"});
console.log("Bridge HTTP",r.status);
if([302,303].includes(r.status)&&r.headers.get("location")?.startsWith("https://script.googleusercontent.com/"))r=await fetch(r.headers.get("location"),{redirect:"error"});
const v=await r.json();
if(v.nonce!==nonce||Object.keys(v.result.data).length!==26)throw Error();
console.log("Bridge verified 26 files")})().catch(()=>{console.log("Bridge unavailable");
process.exit(1)})
}
