/* Pis 7'li — connection management V3.8.2 */
(() => {
 'use strict';
 let client=null, ctx=null, busy=false, serial=0, seq=Date.now(), panel=null, dismissed=new Set(), lastData=null, disabled=false, pending=false;
 const key=()=>`${ctx?.code||''}:${ctx?.token||''}`;
 const nextSeq=()=>seq=Math.max(seq+1,Date.now());
 const clear=()=>{panel?.remove();panel=null;};
 function show(data){
   if(!ctx||document.hidden||!data?.host){clear();return;}
   const candidates=(data.players||[]).filter(p=>p.seconds>=15&&!dismissed.has(p.id));
   for(const p of data.players||[])if(p.seconds<15)dismissed.delete(p.id);
   if(!candidates.length){clear();return;}
   const p=candidates[0]; if(panel?.dataset.id===p.id){panel.querySelector('.p7c382-time').textContent=`${Math.max(0,p.limit-p.seconds)} sn sonra otomatik bot`;return;}
   clear();panel=document.createElement('aside');panel.className='p7c382-panel';panel.dataset.id=p.id;panel.setAttribute('role','alert');
   const head=document.createElement('strong');head.textContent='Oyuncu yanıt vermiyor';
   const msg=document.createElement('p');msg.textContent=`${p.name} ${p.background?'arka planda':'bağlantısı kesilmiş olabilir'}. Yerine bot gelsin mi?`;
   const time=document.createElement('small');time.className='p7c382-time';time.textContent=`${Math.max(0,p.limit-p.seconds)} sn sonra otomatik bot`;
   const buttons=document.createElement('div');
   const wait=document.createElement('button');wait.textContent='Bekle';wait.onclick=()=>{dismissed.add(p.id);clear();};
   const kick=document.createElement('button');kick.textContent='Bot getir';kick.className='p7c382-primary';kick.onclick=async()=>{
     if(!ctx)return; const old=key(), current=ctx;kick.disabled=true;wait.disabled=true;
     try{const {error}=await client.rpc('p7_v382_replace',{p_code:current.code,p_token:current.token,p_target:p.id});if(error)throw error;if(key()===old){clear();current.changed?.();pulse();}}
     catch(e){if(key()===old){current.notice?.(e.message||'İşlem başarısız.');clear();pulse();}}
   };
   buttons.append(wait,kick);panel.append(head,msg,time,buttons);document.body.append(panel);
 }
 async function pulse(){
   if(!ctx||!client||document.hidden||disabled)return;
   if(busy){pending=true;return;}
   busy=true;const old=key(), current=ctx, generation=serial;
   try{
    const {data,error}=await client.rpc('p7_v382_heartbeat',{p_code:current.code,p_token:current.token,p_background:false,p_seq:nextSeq()});
    if(key()!==old||generation!==serial)return;
    if(error){if(error.code==='PGRST202'){disabled=true;current.notice?.('Bağlantı yönetimi SQL kurulumu bulunamadı.');}return;}
    if(data?.removed){clear();current.removed?.();return;}
    lastData=data;show(data); // Existing 3.5 s room polling handles snapshots.
   }catch(_){/* network interruption: server owns timeout */}
   finally{busy=false;if(pending){pending=false;queueMicrotask(pulse);}}
 }
 function markBackground(){
   clear();if(!ctx||!client||disabled)return;
   const cfg=window.P7_CONFIG||{};const payload={p_code:ctx.code,p_token:ctx.token,p_background:true,p_seq:nextSeq()};
   // keepalive allows delivery during navigation or iOS background suspension when supported.
   if(cfg.SUPABASE_URL&&cfg.SUPABASE_KEY){
     const url=cfg.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/p7_v382_heartbeat';
     fetch(url,{method:'POST',headers:{apikey:cfg.SUPABASE_KEY,Authorization:'Bearer '+cfg.SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify(payload),keepalive:true}).catch(()=>{});
   }else client.rpc('p7_v382_heartbeat',payload).then(()=>{},()=>{});
 }
 window.P7Connection382={init(c){client=c;},sync(next){
   const before=key();ctx=next; if(before!==key()){serial++;dismissed.clear();lastData=null;clear();if(ctx){if(document.hidden)markBackground();else pulse();}}
 }};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)markBackground();else pulse();});
 window.addEventListener('pagehide',markBackground);
 window.addEventListener('pageshow',pulse);
 window.addEventListener('online',pulse);
 setInterval(pulse,5000);
})();
