// Only cache a public offline notice; never cache account data or game RPCs.
const CACHE='p7-online-offline-360';
const OFFLINE=new URL('./offline.html',self.registration.scope).href;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.add(new Request(OFFLINE,{cache:'reload'}))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const k of await caches.keys()) if(k.startsWith('p7-online-offline-')&&k!==CACHE) await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
  const r=event.request; const url=new URL(r.url); const scope=new URL(self.registration.scope);
  if(r.method!=='GET'||r.mode!=='navigate'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)) return;
  event.respondWith(fetch(r).catch(async()=> (await caches.match(OFFLINE)) || new Response('İnternet bağlantını kontrol edip tekrar dene.',{headers:{'Content-Type':'text/plain;charset=utf-8'}})));
});

self.addEventListener('push',event=>{let p={};try{p=event.data?.json()||{};}catch(_){}const code=/^\d{6}$/.test(p.code||'')?p.code:null;event.waitUntil(self.registration.showNotification('Pis 7’li Online',{body:typeof p.body==='string'?p.body:'Yeni bildirimin var.',icon:new URL('p7-icon-192.png',self.registration.scope).href,badge:new URL('p7-icon-192.png',self.registration.scope).href,tag:p.kind==='turn'&&code?'turn-'+code:'note-'+String(p.id||Date.now()),data:{code}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();const code=event.notification.data?.code;const url=new URL(self.registration.scope);if(/^\d{6}$/.test(code||''))url.searchParams.set('oda',code);else url.searchParams.set('bildirim','1');event.waitUntil((async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const c=clients.find(x=>x.url.startsWith(self.registration.scope));if(c){if(c.url!==url.href)await c.navigate(url.href);return c.focus();}return self.clients.openWindow(url.href);})());});
