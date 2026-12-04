/* V3.7.0 — cosmetic effects; no game actions or scores are changed. */
(()=>{'use strict';
let client,room=null,seen=new Set(),busy=false,sendBusy=false,localCooldown=0,epoch=0,ctx;
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const on=()=>localStorage.getItem('p7_fun_effects')!=='off';
const motion=()=>localStorage.getItem('p7_animation')!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
const soundOn=()=>on()&&localStorage.getItem('p7_fun_sound')!=='off'&&localStorage.getItem('p7_sound')!=='off';
function unlock(){if(!soundOn())return;try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;ctx ||= new C();if(ctx.state==='suspended')ctx.resume().catch(()=>{});}catch(_){}}
document.addEventListener('pointerdown',unlock,{passive:true});
function sound(kind,level=1){if(!soundOn()||!ctx||ctx.state!=='running')return;try{const t=ctx.currentTime;[0,.13,.26].slice(0,Math.min(3,level)).forEach((off,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type=kind==='chain'?'triangle':'sine';o.frequency.setValueAtTime(kind==='chain'?220+i*120:480-i*95,t+off);o.frequency.exponentialRampToValueAtTime(kind==='chain'?340+i*120:110,t+off+.13);g.gain.setValueAtTime(.07,t+off);g.gain.exponentialRampToValueAtTime(.001,t+off+.16);o.connect(g);g.connect(ctx.destination);o.start(t+off);o.stop(t+off+.17);});}catch(_){}}
const layer=document.createElement('div');layer.id='p7-fun-layer';layer.setAttribute('aria-hidden','true');document.body.append(layer);
function clear(){layer.replaceChildren();}
function point(id){const seat=[...document.querySelectorAll('[data-voice-player]')].find(x=>x.dataset.voicePlayer===id);const el=seat?.querySelector('.avatar')||seat;const r=el?.getBoundingClientRect();return r&&r.width&&r.height?{x:r.left+r.width/2,y:r.top+r.height/2}:null;}
function place(el,p){el.style.left=p.x+'px';el.style.top=p.y+'px';}
function burst(p,emoji){const el=document.createElement('div');el.className='p7-fun-splat';el.textContent=emoji;place(el,p);layer.append(el);setTimeout(()=>el.remove(),1000);}
function banner(title,sub,style='chain',level=1){if(!on()||document.hidden||!room)return;const el=document.createElement('div');el.className='p7-fun-banner '+style;el.dataset.level=String(level);const b=document.createElement('strong'),s=document.createElement('small');b.textContent=title;s.textContent=sub;el.append(b,s);layer.append(el);if(motion()&&style==='chain'){const table=$('.table-shell');table?.classList.add('p7-fun-shake');setTimeout(()=>table?.classList.remove('p7-fun-shake'),420);}sound(style,level);setTimeout(()=>el.remove(),1800);}
function throwFx(event){if(!on()||document.hidden)return;const to=point(event.target),from=point(event.sender),emoji=event.kind==='egg'?'🥚':'🍅';if(!to||!from){banner(emoji,'Masaya şaka geldi!','penalty');return;}if(!motion()){burst(to,emoji);return;}const el=document.createElement('div');el.className='p7-fun-flight';el.textContent=emoji;place(el,from);el.style.setProperty('--dx',(to.x-from.x)+'px');el.style.setProperty('--dy',(to.y-from.y)+'px');layer.append(el);setTimeout(()=>{el.remove();if(room&&!document.hidden){burst(to,event.kind==='egg'?'💥🥚':'💥🍅');sound('throw',1);}},540);}
function absorb(rows){for(const e of Array.isArray(rows)?rows:[]){if(seen.has(e.id))continue;seen.add(e.id);if(Number(e.age)<5000)throwFx(e);}if(seen.size>300)seen=new Set([...seen].slice(-150));}
async function req(r,target=null,kind=null){if(!client)throw Error('Bağlantı yok.');const {data,error}=await client.rpc('p7n_fun',{p_code:r.code,p_token:r.token,p_target:target,p_kind:kind});if(error)throw Error(error.message);return data;}
async function poll(){if(!room||room.status!=='playing'||document.hidden||busy||!on())return;const r=room,e=epoch;busy=true;try{const data=await req(r);if(epoch===e)absorb(data);}catch(err){console.debug('P7 fun',err.message);}finally{busy=false;}}
function sync(r){const key=x=>x?`${x.code}:${x.id}`:'';if(key(room)!==key(r)){epoch++;seen.clear();clear();localCooldown=0;}room=r;if(!r||r.status!=='playing')clear();}
async function send(target,kind){if(!room||room.status!=='playing'||!on())throw Error('Aktif oyun ve eğlence efektleri gerekli.');if(sendBusy||Date.now()<localCooldown)throw Error('10 saniye bekle.');const r=room,e=epoch;sendBusy=true;try{const rows=await req(r,target,kind);if(epoch===e){localCooldown=Date.now()+10000;absorb(rows);}}finally{sendBusy=false;}}
function snapshot(prev,next){if(!prev||!next||!room||prev.code!==next.code||prev.status!=='playing'||Number(prev.round_no)!==Number(next.round_no)||document.hidden||!on())return;const before=Number(prev.penalty)||0,after=Number(next.penalty)||0;
 if(next.status==='playing'&&after>=6&&after>before&&next.top_card?.r==='7'){const count=Math.min(4,Math.round(after/3));banner(count===4?'🔥 +12 KART! 🔥':`🔥 ${count} YEDİ ÜST ÜSTE!`,`Zincir cezası: +${after} kart`,'chain',count);}
 if(before>=6&&after===0&&/ceza olarak/i.test(next.last_action||'')){const p=prev.players?.find(x=>x.id===prev.turn),q=next.players?.find(x=>x.id===prev.turn);const added=Number(q?.count)-Number(p?.count);if(added>0){banner(`😂 ${p?.name||'Oyuncu'} +${added} KART`,added>=12?'Geçmiş olsun, market açarsın artık!':added>=9?'Desteyi de vereydik bari!':'Elin kolun doldu!','penalty',Math.ceil(added/3));const dest=point(prev.turn);if(dest)burst(dest,'😭');}}
}
const settings=()=>`<label class="n360-toggle"><span>Eğlence efektleri</span><input type="checkbox" data-fun-setting="p7_fun_effects" ${on()?'checked':''}></label><label class="n360-toggle"><span>Eğlence sesleri</span><input type="checkbox" data-fun-setting="p7_fun_sound" ${localStorage.getItem('p7_fun_sound')!=='off'?'checked':''}></label>`;
function mini(id){if(!room||room.status!=='playing'||id===room.id)return '';return `<div class="p7-fun-actions"><button data-n-do="throwtomato">🍅 Domates</button><button data-n-do="throwegg">🥚 Yumurta</button></div><small>Yalnızca eğlence amaçlı · 10 saniye arayla</small>`;}
document.addEventListener('change',e=>{const key=e.target.dataset.funSetting;if(!['p7_fun_effects','p7_fun_sound'].includes(key))return;localStorage.setItem(key,e.target.checked?'on':'off');if(!on())clear();});
setInterval(poll,1800);document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else poll();});
window.P7Fun={init:c=>{client=c;},sync,snapshot,send,settings,mini};
})();
