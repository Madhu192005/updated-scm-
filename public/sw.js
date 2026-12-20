// Private inventory and authenticated pages never enter the service worker cache.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>new Response('<meta name="viewport" content="width=device-width"><title>Stockroom offline</title><body style="font:18px system-ui;padding:10%;color:#102b54"><h1>Stockroom is offline</h1><p>Reconnect before recording stock. No changes were queued.</p><a href="">Try again</a></body>',{headers:{'Content-Type':'text/html; charset=utf-8'}})))
})
