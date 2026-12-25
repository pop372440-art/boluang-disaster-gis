const ROOT='1iJupP9boLbCZkJ62Oh1LKEmhFjivNFhp'
const FOLDER='application/vnd.google-apps.folder'
function check(x){if(!x)throw Error('blocked')}
function acl(id){
 const p=Drive.Permissions.list(id,{fields:'nextPageToken,permissions(type,emailAddress,deleted)',pageSize:100})
 check(!p.nextPageToken&&p.permissions.length===2&&p.permissions.every(x=>x.type==='user'&&!x.deleted)&&p.permissions.map(x=>x.emailAddress).sort().join(',')==='pop372440@gmail.com,susytyhow@gmail.com')
}
function children(id){
 acl(id)
 const out=Object.create(null)
 let pageToken
 do{
  const r=Drive.Files.list({q:"'"+id+"' in parents and trashed=false",fields:'nextPageToken,incompleteSearch,files(id,name,mimeType,version)',pageSize:1000,pageToken})
  check(!r.incompleteSearch)
  for(const f of r.files){
   check(!out[f.name]&&!f.mimeType.endsWith('.shortcut'))
   out[f.name]=f
  }
  pageToken=r.nextPageToken
 }while(pageToken)
 return out
}
function hash(bytes){return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes))}
function registry(full){
 const roots=children(ROOT),tree={},data={},versions=[]
 tree[ROOT]={}
 for(const [name,f] of Object.entries(roots)){
  if(!/^หมู่ (0[1-9]|1[0-3]) .+$/.test(name))continue
  check(f.mimeType===FOLDER)
  tree[ROOT][name]=f
  const sub=children(f.id)
  tree[f.id]={}
  for(const n of ['boundary.geojson','patrol.csv']){
   const file=sub[n];acl(file.id)
   tree[f.id][n]=file
   versions.push(JSON.stringify([name,f.id,n,file.id,file.version]))
   if(full)data[file.id]=Utilities.base64Encode(DriveApp.getFileById(file.id).getBlob().getBytes())
  }
 }
 check(versions.length===26)
 return {tree,data,version:hash(Utilities.newBlob(JSON.stringify(versions.sort())).getBytes())}
}
function evidence(q){
 const s=registry(false)
 check(s.version===q.version&&Object.values(s.tree[ROOT]).some(x=>x.id===q.parent))
 const [y,m,n]=q.names
 check(/^25\d\d$/.test(y)&&'มกราคม กุมภาพันธ์ มีนาคม เมษายน พฤษภาคม มิถุนายน กรกฎาคม สิงหาคม กันยายน ตุลาคม พฤศจิกายน ธันวาคม'.split(' ').includes(m)&&/^\d\d-\d\d-\d{4}_\d{4}_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(n)&&n.slice(6,10)===y)
 const write=q.op==='save', blobs=Object.create(null), expected=Object.create(null)
 if(write){
  check(q.files['รายงานภารกิจ.pdf']&&Object.keys(q.files).length>=2)
  for(const [name,b] of Object.entries(q.files)){
   const pdf=name==='รายงานภารกิจ.pdf'
   check(pdf||/^ภาพที่ 0[1-5]\.jpg$/.test(name))
   check(pdf?b.startsWith('JVBER'):b.startsWith('/9j/'))
   const bytes=Utilities.base64Decode(b)
   expected[name]=hash(bytes)
   blobs[name]=Utilities.newBlob(bytes,pdf?'application/pdf':'image/jpeg',name)
  }
 }
 let id=q.parent
 for(const name of [y,m,n]){
  let f=children(id)[name]
  if(!f){
   if(!write)return {}
   const created=DriveApp.getFolderById(id).createFolder(name)
   f=children(id)[name];check(f.id===created.getId())
  }
  check(f.mimeType===FOLDER);id=f.id
 }
 const files=children(id)
 for(const f of Object.values(files))acl(f.id)
 if(!write)return {}
 function verify(f){acl(f.id);check(expected[f.name]&&hash(DriveApp.getFileById(f.id).getBlob().getBytes())===expected[f.name])}
 Object.values(files).forEach(verify)
 for(const name of Object.keys(blobs)){
  if(files[name])continue
  check(!children(id)[name])
  const created=DriveApp.getFolderById(id).createFile(blobs[name])
  const f=children(id)[name];check(f.id===created.getId());verify(f)
 }
 const final=Object.values(children(id))
 check(final.length===Object.keys(expected).length)
 final.forEach(verify)
 return {verified:expected}
}
function doPost(e){
 let lock
 try{
  const key=PropertiesService.getScriptProperties().getProperty('PATROL_GAS_KEY')
  const {body,mac}=JSON.parse(e.postData.contents)
  check(key&&key.length>=32&&Utilities.base64Encode(Utilities.computeHmacSha256Signature(body,key))===mac)
  const q=JSON.parse(body)
  check(['registry','check','save'].includes(q.op)&&Math.abs(Date.now()-q.ts)<120000&&/^[a-f0-9]{32}$/.test(q.nonce))
  lock=LockService.getScriptLock();lock.waitLock(10000)
  const cache=CacheService.getScriptCache()
  check(!cache.get(q.nonce));cache.put(q.nonce,'1',300)
  const result=q.op==='registry'?registry(true):evidence(q)
  return ContentService.createTextOutput(JSON.stringify({nonce:q.nonce,result})).setMimeType(ContentService.MimeType.JSON)
 }catch(err){return ContentService.createTextOutput('{}')}
 finally{if(lock&&lock.hasLock())lock.releaseLock()}
}
function verifySetup(){registry(false);DriveApp.getFolderById(ROOT).getName()}
