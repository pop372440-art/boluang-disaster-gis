const shell='bl-patrol-shell-v1'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url)
 if(request.method!=='GET'||url.origin!==self.location.origin)return
 if(request.mode==='navigate'&&url.pathname==='/patrol'){
  event.respondWith((async()=>{
   try{
    const response=await fetch(request,{signal:AbortSignal.timeout(6500)})
    if(response.status<500)return response
   }catch{}
   return await (await caches.open(shell)).match('/patrol',{ignoreVary:true})||Response.error()
  })())
 }else if(url.pathname.startsWith('/_next/static/')||['/patrol.webmanifest','/android-chrome-192x192.png','/android-chrome-512x512.png'].includes(url.pathname)){
  event.respondWith(caches.open(shell).then(async c=>await c.match(request,{ignoreVary:true})||fetch(request)))
 }
})
