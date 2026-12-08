// V3.8.4: public app shell cache; no API, account data or game RPC caching.
const CACHE='p7-shell-384';
const SCOPE=new URL(self.registration.scope);
const ROOT=SCOPE.href;
const OFFLINE=new URL('offline.html',ROOT).href;
const CDN='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
const LOCAL=new Set(['config.js','push-public.js','push370.js','fun370.js','next360.js','social.js','pwa.js','voice.js','table-chat.js','connection382.js','app.js','styles.css','pwa.css','voice.css','table-chat.css','next360.css','fun370.css','connection382.css','manifest.webmanifest','p7-icon-192.png','p7-icon-512.png','p7-apple-icon.png','offline.html','offline-engine.js','offline-ui.js','offline.css']);
const PREWARM=['./','config.js?v=2.1.0','push-public.js?v=360','push370.js?v=370','fun370.js?v=370','next360.js?v=383','social.js?v=362','pwa.js?v=360','voice.js?v=350','table-chat.js?v=353','connection382.js?v=383','app.js?v=382','styles.css?v=3.4.4-club','pwa.css?v=345','voice.css?v=350','table-chat.css?v=353','next360.css?v=364','fun370.css?v=370','connection382.css?v=382','offline.html','offline-engine.js','offline-ui.js','offline.css'];
function good(r){return r&&(r.ok||r.type==='opaque');}
async function refresh(request,key,timeout=8000){
 const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),timeout);
 try{const res=await fetch(request,{signal:ctl.signal,cache:'no-cache'});if(good(res)){try{const cache=await caches.open(CACHE);await cache.put(key,res.clone());}catch(e){console.warn('P7 cache',e);}}return res;}finally{clearTimeout(timer);}
}
function localPath(u){return u.origin===SCOPE.origin&&u.pathname.startsWith(SCOPE.pathname)?u.pathname.slice(SCOPE.pathname.length):null;}
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{await Promise.allSettled(PREWARM.map(path=>{const url=new URL(path,ROOT).href;return refresh(new Request(url,{credentials:'same-origin'}),url,5000);}));await self.skipWaiting();})());
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys()){if(key.startsWith('p7-shell-')&&key!==CACHE)await caches.delete(key);}await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url),path=localPath(u);
 if(r.method!=='GET')return;
 const navigation=r.mode==='navigate'&&(path===''||path==='index.html');
 const staticFile=path!==null&&LOCAL.has(path)&&r.mode!=='navigate';
 const cdn=u.href===CDN&&r.destination==='script';
 if(!navigation&&!staticFile&&!cdn)return;
 // All root query strings serve the same public HTML; the browser retains its own URL.
 const key=navigation?ROOT:r;
 const network=refresh(navigation?new Request(ROOT,{credentials:'same-origin'}):r,key).catch(()=>null);
 event.waitUntil(network.then(()=>undefined));
 event.respondWith((async()=>{
   let cached;try{cached=await (await caches.open(CACHE)).match(key);}catch(_){}
   if(cached)return cached;
   const response=await network;
   if(response&&good(response))return response;
   if(navigation){return (await caches.match(OFFLINE))||new Response('İnternet bağlantısını kontrol edip tekrar dene.',{headers:{'Content-Type':'text/plain;charset=utf-8'}});}
   return response||Response.error();
 })());
});
self.addEventListener('push',event=>{let p={};try{p=event.data?.json()||{};}catch(_){}const code=/^\d{6}$/.test(p.code||'')?p.code:null;event.waitUntil(self.registration.showNotification('Pis 7’li Online',{body:typeof p.body==='string'?p.body:'Yeni bildirimin var.',icon:new URL('p7-icon-192.png',self.registration.scope).href,badge:new URL('p7-icon-192.png',self.registration.scope).href,tag:p.kind==='turn'&&code?'turn-'+code:'note-'+String(p.id||Date.now()),data:{code}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();const code=event.notification.data?.code;const url=new URL(self.registration.scope);if(/^\d{6}$/.test(code||''))url.searchParams.set('oda',code);else url.searchParams.set('bildirim','1');event.waitUntil((async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const c=clients.find(x=>x.url.startsWith(self.registration.scope));if(c){if(c.url!==url.href)await c.navigate(url.href);return c.focus();}return self.clients.openWindow(url.href);})());});

