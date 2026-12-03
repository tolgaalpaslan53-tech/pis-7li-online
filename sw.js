// Only cache a public offline notice; never cache account data or game RPCs.
const CACHE='p7-online-offline-345';
const OFFLINE=new URL('./offline.html',self.registration.scope).href;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.add(new Request(OFFLINE,{cache:'reload'})))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const k of await caches.keys()) if(k.startsWith('p7-online-offline-')&&k!==CACHE) await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
  const r=event.request; const url=new URL(r.url); const scope=new URL(self.registration.scope);
  if(r.method!=='GET'||r.mode!=='navigate'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)) return;
  event.respondWith(fetch(r).catch(async()=> (await caches.match(OFFLINE)) || new Response('İnternet bağlantını kontrol edip tekrar dene.',{headers:{'Content-Type':'text/plain;charset=utf-8'}})));
});
