/* Room-only text chat. Independent of voice and game RPCs. */
(() => {
 'use strict';
 let client=null, room=null, session=null, dialog=null, expiryTimer=null;
 const $=s=>dialog?.querySelector(s);
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8H5l1.6-3.4A8 8 0 1 1 20 11.5Z"/><path d="M8 11h8m-8 3h5" stroke-linecap="round"/></svg>';
 const alive=s=>session===s;
 const presets=['İyi oyunlar!','Eyvah! 😂','Sıra sende!','Güzel hamle!','Rövanş?','Yandık!'];
 function messageTime(t){try{return new Date(t).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});}catch(_){return '';}}
 function status(text=''){if($('#p7-chat-status'))$('#p7-chat-status').textContent=text;}
 function paint(){
   const s=session, now=Date.now();
   const nav=document.querySelector('[data-chat-open]');
   if(nav){const el=nav.querySelector('.chat-nav-icon');if(el&&!el.dataset.ready){el.innerHTML=icon;el.dataset.ready='1';}const b=nav.querySelector('.chat-unread');if(b){b.hidden=!s?.unread;b.textContent=s?.unread>99?'99+':String(s?.unread||'');}}
   document.querySelectorAll('[data-voice-player]').forEach(el=>{
     const id=el.dataset.voicePlayer, msg=s?.bubbles.get(id);let bubble=el.querySelector('.p7-table-bubble');
     if(!msg||msg.until<=now){bubble?.remove();return;}
     if(!bubble){bubble=document.createElement('span');bubble.className='p7-table-bubble';el.append(bubble);}
     if(bubble.dataset.id!==msg.id){bubble.dataset.id=msg.id;bubble.textContent=msg.body;}
   });
   clearTimeout(expiryTimer);if(s){const ends=[...s.bubbles.values()].map(b=>b.until).filter(t=>t>now);if(ends.length)expiryTimer=setTimeout(()=>{if(alive(s)){for(const [id,b] of s.bubbles)if(b.until<=Date.now())s.bubbles.delete(id);paint();}},Math.min(...ends)-now+25);}
   if(!dialog?.open||!s)return;
   const list=$('#p7-chat-list'), key=JSON.stringify(s.messages.map(m=>m.id));
   if(list.dataset.key!==key){const bottom=list.scrollHeight-list.scrollTop-list.clientHeight<50||!list.dataset.key;list.dataset.key=key;
     list.innerHTML=s.messages.length?s.messages.map(m=>`<article class="p7-chat-message ${m.player===s.id?'mine':''}"><div><strong>${m.player===s.id?'Sen':esc(m.name)}</strong><time>${esc(messageTime(m.time))}</time></div><p>${esc(m.body)}</p></article>`).join(''):'<p class="p7-chat-empty">Henüz mesaj yok. İlk mesajı sen gönder!</p>';if(bottom)list.scrollTop=list.scrollHeight;}
   status(s.error||(s.loading?'Mesajlar yükleniyor…':''));
   $('#p7-chat-send').disabled=s.sending||!$('#p7-chat-input').value.trim();
   dialog.querySelectorAll('[data-chat-preset]').forEach(b=>b.disabled=s.sending);
 }
 function absorb(s,data){
   if(!alive(s)||!Array.isArray(data?.messages))return;
   const server=Date.parse(data.server_time)||Date.now();
   const messages=data.messages;const latest=messages.at(-1)?.id;
   // Ignore a poll response that predates a completed send.
   if(latest&&s.lastId&&BigInt(latest)<BigInt(s.lastId))return;
   const first=!s.initialized;let unread=0;
   for(const m of messages){
     const fresh=!s.lastId||BigInt(m.id)>BigInt(s.lastId);
     if(!fresh)continue;
     const age=Math.max(0,server-Date.parse(m.time));
     if(age<6000){s.bubbles.set(m.player,{id:m.id,body:m.body,until:Date.now()+6000-age});}
     if(!first&&m.player!==s.id&&!dialog?.open)unread++;
   }
   s.initialized=true;s.messages=messages;s.unread+=unread;if(latest)s.lastId=latest;s.loading=false;s.error='';paint();
 }
 async function rpc(s,body=null,id=null){
   if(!client)throw Error('Sohbet bağlantısı yapılandırılmamış.');
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
   try{let req=client.rpc('p7_table_chat',{p_code:s.code,p_token:s.token,p_message:body,p_message_id:id});if(req.abortSignal)req=req.abortSignal(ctrl.signal);const {data,error}=await req;if(error)throw Error(error.message||'Sohbet bağlantısı kurulamadı.');return data;}finally{clearTimeout(timer);}
 }
 async function poll(s){if(!alive(s))return;try{absorb(s,await rpc(s));}catch(e){if(alive(s)){s.loading=false;s.error='Sohbet bağlantısı kurulamadı. '+(e.message||'');paint();}}finally{if(alive(s))s.timer=setTimeout(()=>poll(s),document.hidden?5000:1500);}}
 function stop(){const s=session;session=null;if(s)clearTimeout(s.timer);clearTimeout(expiryTimer);if(dialog?.open)dialog.close();if(dialog){$('#p7-chat-input').value='';$('#p7-chat-count').textContent='0/160';$('#p7-chat-list').innerHTML='';delete $('#p7-chat-list').dataset.key;}document.querySelectorAll('.p7-table-bubble').forEach(x=>x.remove());}
 function syncRoom(next){room=next;const valid=next&&next.token&&next.id&&next.status!=='lobby';if(!valid){if(session)stop();return;}if(session?.code!==next.code||session?.id!==next.id||session?.token!==next.token){stop();session={code:next.code,token:next.token,id:next.id,messages:[],bubbles:new Map(),lastId:null,initialized:false,unread:0,loading:true,sending:false,error:'',pending:null};poll(session);}paint();}
 function createDialog(){
   dialog=document.createElement('dialog');dialog.id='p7-table-chat';dialog.setAttribute('aria-labelledby','p7-chat-title');
   dialog.innerHTML=`<header class="p7-chat-header"><span class="p7-chat-symbol">${icon}</span><div><small>OYUN MASASI</small><h2 id="p7-chat-title">Masa mesajları</h2></div><button type="button" data-chat-close aria-label="Kapat">×</button></header><p class="p7-chat-description">Sadece bu odadaki oyuncular görür. Gönderdiğin mesaj masada kısa süre görünür.</p><div id="p7-chat-list" role="log" aria-label="Mesaj geçmişi"></div><p id="p7-chat-status" role="status"></p><div class="p7-chat-quick"><small>HAZIR MESAJLAR</small><div>${presets.map((p,i)=>`<button type="button" data-chat-preset="${i}">${esc(p)}</button>`).join('')}</div></div><form id="p7-chat-form"><label for="p7-chat-input">Mesajın <span id="p7-chat-count">0/160</span></label><input id="p7-chat-input" maxlength="160" autocomplete="off" placeholder="Masaya bir mesaj yaz…" enterkeyhint="send"/><button id="p7-chat-send" type="submit">Gönder ve masaya dön</button></form>`;
   document.body.append(dialog);dialog.addEventListener('click',e=>{if(e.target.closest('[data-chat-close]'))dialog.close();const b=e.target.closest('[data-chat-preset]');if(b)send(presets[Number(b.dataset.chatPreset)]);});
   $('#p7-chat-input').addEventListener('input',()=>{$('#p7-chat-count').textContent=$('#p7-chat-input').value.length+'/160';paint();});
   $('#p7-chat-form').addEventListener('submit',e=>{e.preventDefault();send($('#p7-chat-input').value);});
 }
 function open(){if(!session)return;if(!dialog)createDialog();if(!dialog.open){dialog.showModal();session.unread=0;$('#p7-chat-list').scrollTop=$('#p7-chat-list').scrollHeight;}paint();}
 async function send(text){const s=session,body=String(text??'').trim();if(!s||s.sending||!body||body.length>160)return;
   s.sending=true;s.error='';const id=s.pending?.body===body?s.pending.id:crypto.randomUUID();s.pending={body,id};paint();
   try{const data=await rpc(s,body,id);if(!alive(s))return;absorb(s,data);s.pending=null;$('#p7-chat-input').value='';$('#p7-chat-count').textContent='0/160';dialog.close();}
   catch(e){if(alive(s)){s.error=e.message||'Mesaj gönderilemedi. Tekrar dene.';if($('#p7-chat-input')){$('#p7-chat-input').value=body;$('#p7-chat-count').textContent=body.length+'/160';}}}
   finally{if(alive(s)){s.sending=false;paint();}}
 }
 document.addEventListener('click',e=>{if(e.target.closest?.('[data-chat-open]'))open();});
 window.P7TableChat={init:c=>{client=c;},syncRoom};
})();
