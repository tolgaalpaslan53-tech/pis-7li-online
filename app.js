/* Pis 7'li Online — GitHub Pages + Supabase (no build step) */
(() => {
  'use strict';
  const $ = (sel) => document.querySelector(sel);
  const root = $('#app');
  const SUITS = {S:{symbol:'♠',name:'Maça',color:'black'},H:{symbol:'♥',name:'Kupa',color:'red'},D:{symbol:'♦',name:'Karo',color:'red'},C:{symbol:'♣',name:'Sinek',color:'black'}};
  const RANK_ORDER = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
  const cfg = window.P7_CONFIG || {};
  const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.SUPABASE_URL || '') &&
      typeof cfg.SUPABASE_KEY === 'string' && cfg.SUPABASE_KEY.length > 35 &&
      !/BURAYA|PROJE|SECRET|SERVICE_ROLE/i.test(cfg.SUPABASE_KEY) && !!window.supabase?.createClient;
  const client = configured ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
  }) : null;

  const app = {
    screen:'home', room:null, code:null, token:null, name:localStorage.getItem('p7_name') || '',
    joinCode:new URLSearchParams(location.search).get('oda') || '', busy:false,
    preview:false, rulesOpen:false, suitPicker:false, selected:null,
    connection:'', error:'', sound:localStorage.getItem('p7_sound') !== 'off', effect:null,effectUntil:0, moves:[], movesRound:null, movesOpen:false, panel:null, vibration:localStorage.getItem('p7_vibration')!=='off', animation:localStorage.getItem('p7_animation')!=='off'
  };
  let channel = null, pollTimer = null, refreshBusy = false, toastTimer = null, lastSnapshot = 0, effectTimer = null;
  const escapeHTML = (v) => String(v ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const suit = s => SUITS[s] || SUITS.S;
  const isMe = (p) => p?.id === app.room?.my_id;
  const myTurn = () => app.room?.status==='playing' && app.room?.turn===app.room?.my_id;
  const isHost = () => app.room?.host_id===app.room?.my_id;
  const getTop = () => app.room?.top_card;
  const rankName = r => ({A:'As',J:'Vale',Q:'Kız',K:'Papaz'})[r] || r;
  const showToast = (msg, error=false) => {
    const el=$('#toast'); if (!el) return;
    el.textContent=msg; el.className=`toast-region show ${error?'error':''}`;
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.className='toast-region',3900);
  };
  const vibrate = pattern => { if(app.vibration && !document.hidden && navigator.vibrate) try {navigator.vibrate(pattern);}catch(_){} };
  const motionEnabled = () => app.animation && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const beep = () => {
    if (!app.sound) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      const ctx = new C(), o=ctx.createOscillator(), g=ctx.createGain();
      o.type='sine'; o.frequency.setValueAtTime(620,ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(820,ctx.currentTime+.09);
      g.gain.setValueAtTime(.04,ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.13);
      o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.14);
      o.onended=()=>ctx.close();
    }catch(_){}
  };
  const storageFor = (code) => 'p7_room_'+code;
  const randomToken = () => {
    if (crypto?.randomUUID) return crypto.randomUUID();
    const a=new Uint8Array(16); crypto.getRandomValues(a);
    a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;
    const h=[...a].map(x=>x.toString(16).padStart(2,'0')).join('');
    return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
  };
  const errorMessage = err => (err?.message || 'İşlem tamamlanamadı.').replace(/^P0001:\s*/,'').replace(/\s*\(SQLSTATE.*$/,'');

  function canPlay(card, r=app.room){
    if (!card || !r || r.status!=='playing') return false;
    if (r.opening_club) return card.s==='C' && !['7','J','A','10'].includes(card.r);
    if (r.my_first_turn) return card.s==='C' && !['7','10','J','A'].includes(card.r);
    if (r.penalty>0) return card.r==='7';
    if (r.ace_chain) return card.r==='A' || card.s===r.active_suit;
    return card.r==='J' || card.s===r.active_suit || card.r===r.top_card?.r;
  }
  function canDraw(){
    // Kart çekme, kendi sırası boyunca her zaman kullanılabilir.
    return myTurn() && app.room?.status==='playing';
  }
  const findSelected = () => (app.room?.hand||[]).find(c=>c.id===app.selected);
  const cardName = c => c ? `${rankName(c.r)} ${suit(c.s).name}` : '';
  const byName = (id) => app.room?.players?.find(p=>p.id===id)?.name || 'Oyuncu';
  const roundTotal = r => Number(r?.round_total) || 5;
  const roundNo = r => Number(r?.round_no) || 1;
  const score = (r,id) => Number(r?.scores?.[id]) || 0;
  const lastPoints = (r,id) => Number(r?.last_points?.[id]) || 0;
  const standings = r => [...(r?.players||[])].sort((a,b)=>score(r,a.id)-score(r,b.id) || a.name.localeCompare(b.name,'tr'));
  // Sunucu dizisinde +1 saat yönüdür. Her oyuncu kendisini altta görür.
  function relativeSeats(r){
    const players=Array.isArray(r.players)?r.players:[];
    const i=players.findIndex(p=>p.id===r.my_id);
    if(i<0) return [];
    const others=players.slice(i+1).concat(players.slice(0,i));
    const positions=others.length===1?['top']:others.length===2?['left','right']:['left','top','right'];
    return others.map((player,index)=>({player,position:positions[index]}));
  }
  function cardPoints(c, modern=true){
    const rank=String(c?.r||'');
    if(rank==='A') return modern?1:15;
    if(rank==='7') return modern?21:20;
    if(rank==='J') return modern?11:10;
    if(rank==='Q') return 12;
    if(rank==='K') return 13;
    return ['2','3','4','5','6','8','9','10'].includes(rank)?Number(rank):null;
  }
  function finishHistory(r){
    return (Array.isArray(r.history)?r.history:[]).find(h=>Number(h.round)===roundNo(r))||{};
  }
  function finishMultiplier(r){
    const h=finishHistory(r), n=Number(h.finish_multiplier ?? r.finish_multiplier);
    return [1,2,3,4,6,9,12].includes(n)?n:null;
  }
  function penaltyDetails(r){
    if(r.status!=='finished') return '';
    const h=finishHistory(r), modern=h.scoring_version==='3.8.0';
    const detail=modern?h.score_breakdown?.[r.my_id]:null;
    const cards=Array.isArray(detail?.cards)?detail.cards:Array.isArray(r.hand)?r.hand:[];
    const hasScore=r.last_points?.[r.my_id]!=null && Number.isFinite(Number(r.last_points[r.my_id]));
    const actual=hasScore?Number(r.last_points[r.my_id]):null;
    const rank=h.finish_rank ?? r.finish_rank;
    const multiplier=finishMultiplier(r);
    const reason=rank==='7'?'7 ile bitiş — ceza kartları dahil':rank==='J'?'Vale ile bitiş':rank==='10'?'10 ile bitiş':rank==='A'?'Eski As bitişi':rank?'Normal bitiş':'El sonu çarpanı';
    const values=cards.map(c=>Number.isInteger(c.points)&&modern?c.points:cardPoints(c,modern)), valid=values.every(v=>v!==null);
    const subtotal=valid?values.reduce((a,b)=>a+b,0):null;
    const drawnIds=new Set((Array.isArray(detail?.drawn_cards)?detail.drawn_cards:[]).map(c=>c.id));
    const initial=Number(detail?.initial_sevens)||0, drawn=Number(detail?.drawn_count)||0, missing=Number(detail?.undrawn_count)||0;
    const drawnSevens=(Array.isArray(detail?.drawn_cards)?detail.drawn_cards:[]).filter(c=>c.r==='7').length;
    const calculated=subtotal!==null && multiplier!==null?subtotal*multiplier:null;
    const matches=hasScore && calculated!==null && calculated===actual;
    const won=r.winner_id===r.my_id;
    const displayCards=cards.map((c,i)=>({c,points:values[i]})).sort((a,b)=>a.c.s.localeCompare(b.c.s)||RANK_ORDER.indexOf(a.c.r)-RANK_ORDER.indexOf(b.c.r));
    return `<section class="penalty-detail" aria-label="Kendi el sonu ceza puanın">
      <div class="penalty-title"><div><h3>El Sonu Detayı</h3></div><strong>${hasScore?'+'+actual:'—'}<small>PUAN</small></strong></div>
      ${won?'<p class="penalty-note">Eli kazandığın için ceza puanı almazsın.</p>':`<div class="penalty-card-label">Elinde kalan kartlar (${cards.length})</div>
      ${detail?`<p class="penalty-note">Başlangıçtaki 7: ${initial} · İlk çekme cezası: ${initial*3} kart<br>Çekilen yeni 7: ${drawnSevens} · Ek ceza: ${drawnSevens*3} kart<br>Toplam çekilen: ${drawn} kart${missing?` · Deste tükendi, çekilemeyen: ${missing}`:''}</p>`:''}
      ${cards.length?`<div class="penalty-cards">${displayCards.map(({c,points})=>`<div class="penalty-card-item"><div class="penalty-mini-card ${suit(c.s).color==='red'?'red':''}" aria-label="${escapeHTML(cardName(c))}"><b>${escapeHTML(c.r)}</b><span>${suit(c.s).symbol}</span></div><strong>${points===null?'—':points} p</strong>${drawnIds.has(c.id)?'<small title="Ceza olarak çekildi">+ Çekilen</small>':''}</div>`).join('')}</div>`:'<p class="penalty-note">Elinde kalan kart bilgisi bulunamadı.</p>'}
      <div class="penalty-equation"><div><small>Kart toplamı</small><b>${subtotal===null?'—':subtotal}</b></div><span>×</span><div><small>Çarpan</small><b>${multiplier??'—'}</b></div><span>=</span><div class="penalty-total"><small>Ceza puanın</small><b>${hasScore?actual:'—'}</b></div></div>
      <p class="penalty-note">${escapeHTML(reason)}${matches?' · Hesap doğrulandı.':calculated!==null && hasScore?' · Kart hesabı '+calculated+'; resmi sunucu puanı '+actual+'.': ' · Resmi puan sunucudan alınır.'}</p>`}
      <div class="penalty-match-total">Maçtaki toplam ceza <b>${score(r,r.my_id)} puan</b></div></section>`;
  }
  // Rozetler yalnizca sunucunun tamamladigi el gecmisinden hesaplanir.
  const BADGES = {
    seven:{icon:'👑',name:'Yedili Kralı',description:'7 ile el bitir'},
    streak:{icon:'🔥',name:'Seri Şampiyon',description:'Üst üste 3 el kazan'},
    comeback:{icon:'🚀',name:'Efsane Dönüş',description:'Sonunculuktan liderliğe yüksel'},
    master:{icon:'⚡',name:'Ceza Ustası',description:'+12 veya üzeri 7 zincirini oluştur'}
  };
  function achievements(r){
    const history=Array.isArray(r?.history)?r.history:[];
    const players=r?.players||[];
    const awarded=[];
    history.forEach((h,i)=>{
      const add=(id,who)=>{if(who && players.some(p=>p.id===who)) awarded.push({id,who,round:Number(h.round)||i+1,...BADGES[id]});};
      if(h.finish_rank==='7' || h.seven_finish) add('seven',h.winner_id);
      if(h.seven_master_id) add('master',h.seven_master_id);
      if(i>=2 && h.winner_id && history[i-1]?.winner_id===h.winner_id && history[i-2]?.winner_id===h.winner_id) {
        // Aynı üç el içindeki seriye bir kez rozet verilir.
        if(i===2 || history[i-3]?.winner_id!==h.winner_id) add('streak',h.winner_id);
      }
      if(i>0 && players.length>=2){
        const prev=history[i-1]?.totals||{}, current=h.totals||{};
        const prior=players.map(p=>Number(prev[p.id]));
        const now=players.map(p=>Number(current[p.id]));
        if(prior.every(Number.isFinite) && now.every(Number.isFinite)){
          const worst=Math.max(...prior),best=Math.min(...now);
          // Bir onceki elde tek basina sonuncu, bu elde tek basina lider.
          const previousLast=players.filter(p=>Number(prev[p.id])===worst);
          const newFirst=players.filter(p=>Number(current[p.id])===best);
          if(previousLast.length===1 && newFirst.length===1 && previousLast[0].id===newFirst[0].id) {
            add('comeback',newFirst[0].id);
          }
        }
      }
    });
    return awarded;
  }
  function badgePanel(r){
    const got=achievements(r),last=got.filter(x=>x.round===roundNo(r));
    const tally=Object.values(BADGES).map((b)=>({b,count:got.filter(x=>x.name===b.name).length}));
    return `<div class="panel-card badge-panel"><div class="badge-heading"><h3>🏅 Başarı Rozetleri</h3><small>${got.length} kazanıldı</small></div>
      <div class="badge-grid">${tally.map(({b,count})=>`<div class="badge-tile ${count?'earned':''}" title="${escapeHTML(b.description)}"><span>${b.icon}</span><b>${escapeHTML(b.name)}</b><small>${count?`${count} kez`:'Henüz yok'}</small></div>`).join('')}</div>
      ${last.length && r.status==='finished'?`<div class="badge-latest">Bu el: ${last.map(x=>`${x.icon} ${escapeHTML(byName(x.who))} — ${escapeHTML(x.name)}`).join(' · ')}</div>`:''}</div>`;
  }
  function tableRanking(r){
    return `<div class="table-ranking" aria-label="Canlı puan sıralaması"><div class="table-ranking-title"><span>🏆 SKOR TABLOSU</span><small>En az puan kazanır</small></div><div class="table-ranking-grid" style="--players:${r.players.length}">${standings(r).map((p,i)=>
      `<div class="table-ranking-person ${i===0?'leading':''} ${p.id===r.my_id?'ranking-me':''}"><b>${i===0?'👑 ':''}${i+1}.</b><span>${escapeHTML(p.name)}${p.id===r.my_id?' <small>(Sen)</small>':''}</span><strong>${score(r,p.id)} <small>puan</small></strong></div>`).join('')}</div></div>`;
  }
  function tableEffect(){
    if(!app.animation || !app.effect || Date.now()>app.effectUntil) return '';
    return `<div class="table-effect ${escapeHTML(app.effect.style)}" role="status" aria-live="polite"><strong>${escapeHTML(app.effect.title)}</strong><span>${escapeHTML(app.effect.detail||'')}</span></div>`;
  }
  function triggerEffect(style,title,detail=''){
    if(!app.animation) return;
    app.effect={style,title,detail};app.effectUntil=Date.now()+2000;
    clearTimeout(effectTimer);
    effectTimer=setTimeout(()=>{app.effect=null;if(app.screen==='room'&&app.room?.status==='playing')render();},2100);
  }
  function scoreRows(r,finished=false){
    return standings(r).map((p,i)=>`<div class="score-row ${p.id===r.my_id?'is-mine':''}">
      <span class="score-rank">${i+1}.</span><span class="score-name">${escapeHTML(p.name)}${p.id===r.my_id?' <small>(Sen)</small>':''}</span>
      ${finished?`<span class="score-hand">Bu el <b>+${lastPoints(r,p.id)}</b></span>`:''}
      <strong>${score(r,p.id)} <small>puan</small></strong></div>`).join('');
  }
  function historyHTML(r){
    const h=Array.isArray(r.history)?r.history:[];
    if(!h.length) return '<p class="no-history">Henüz tamamlanan el yok.</p>';
    return `<details class="score-history"><summary>Önceki elleri gör (${h.length})</summary><div class="history-list">${[...h].reverse().map(x=>
      `<div class="history-item"><b>${Number(x.round)}. el</b><span>${escapeHTML(byName(x.winner_id))} kazandı</span><small>${r.players.map(p=>`${escapeHTML(p.name)} +${Number(x.points?.[p.id]||0)}`).join(' · ')}</small></div>`).join('')}</div></details>`;
  }
  function cardHTML(card, options={}){
    const s=suit(card.s), classes=['card-face',s.color==='red'?'card-red':'card-black'];
    if (options.selectable) classes.push('in-hand');
    if (options.selected) classes.push('selected');
    if (options.legal) classes.push('legal');
    if (options.disabled) classes.push('unavailable');
    return `<button type="button" class="${classes.join(' ')}" ${options.selectable?`data-card="${escapeHTML(card.id)}"`:''} ${options.selectable?'':'disabled'} aria-label="${escapeHTML(cardName(card))}" aria-pressed="${options.selected?'true':'false'}">
      <span class="card-corner">${escapeHTML(card.r)}<span>${s.symbol}</span></span>
      <span class="card-center">${s.symbol}</span>
      <span class="card-corner inverse">${escapeHTML(card.r)}<span>${s.symbol}</span></span>
    </button>`;
  }
  function cardBacks(count){
    if (!count) return '<span class="no-cards">Kart yok</span>';
    const visible=Math.min(count,6);
    return `<span class="back-fan" aria-label="${count} kapalı kart">${Array.from({length:visible},(_,i)=>`<span class="card-back" style="--i:${i};--n:${visible}"><span>♠</span></span>`).join('')}</span>`;
  }
  function playerAvatar(name, extra='', bot=false) {
    if(bot) return `<span class="avatar robot-avatar ${extra}" aria-label="Bot"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 10V5" stroke="#c7d4dc" stroke-width="2"/><circle cx="20" cy="4" r="2" fill="#e7c77c"/><rect x="5" y="11" width="30" height="24" rx="10" fill="#e4e9e8"/><rect x="9" y="15" width="22" height="14" rx="6" fill="#14232e"/><circle cx="15" cy="22" r="3" fill="#55d8ff"/><circle cx="25" cy="22" r="3" fill="#55d8ff"/><path d="M16 32h8" stroke="#778e97" stroke-width="2"/></svg></span>`;
    const palette=['#ad8151','#406f66','#566a9f','#a45d73','#80629c','#9a814e'];
    const code=Array.from(name||'X').reduce((a,c)=>a+c.charCodeAt(0),0);
    return `<span class="avatar ${extra}" style="--avatar-color:${palette[code%palette.length]}">${escapeHTML((name||'?').slice(0,1).toUpperCase())}</span>`;
  }
  function header(){
    return `<header class="topbar">
      <a href="#" data-action="home" class="brand" aria-label="Pis 7'li Online">
        <span class="brand-icon">♠</span><span class="brand-words">Pis <em>7'li</em><small>ONLINE</small></span>
      </a>
      <div class="topbar-right">
        <button class="topbar-button" data-action="social">👤 <span class="desktop-only">Sosyal</span></button>
        ${app.room&&!app.preview?`<span class="connected-pill"><i></i>${escapeHTML(app.connection==='SUBSCRIBED'?'CANLI BAĞLANTI':'ONLINE OYUN')}</span>`:''}
        <button class="topbar-button" data-action="sound" title="Sesi aç/kapat">${app.sound?'♫':'♪'}<span class="desktop-only"> Ses ${app.sound?'Açık':'Kapalı'}</span></button>
        <button class="topbar-button" data-action="rules">ⓘ <span class="desktop-only">Kurallar</span></button>
        ${app.room&&!app.preview?`<button class="topbar-button quit" data-action="leave">Çıkış</button>`:''}
        ${app.preview?`<button class="topbar-button" data-action="close-preview">Önizlemeden Çık</button>`:''}
      </div>
    </header>`;
  }
  function decorCards(){return `<div class="hero-cards" aria-hidden="true"><div class="float-card card-one"><b>7</b><span>♥</span></div><div class="float-card card-two"><b>A</b><span>♣</span></div><div class="float-card card-three"><b>J</b><span>♠</span></div></div>`;}
const UI_ICONS={"home": "<path d=\"m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z\"/>", "profile": "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21v-2a8 8 0 0 1 16 0v2\"/>", "friends": "<circle cx=\"9\" cy=\"8\" r=\"3\"/><path d=\"M2 21v-3a7 7 0 0 1 14 0v3M17 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2\"/>", "groups": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/>", "history": "<path d=\"M8 21h8m-4-4v4M7 3h10v8a5 5 0 0 1-10 0zM7 5H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4\"/>", "invites": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m3 7 9 6 9-6\"/>", "create": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"3\"/><path d=\"M12 8v8m-4-4h8\"/>", "join": "<path d=\"M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M3 12h12m-5-5 5 5-5 5\"/>", "rules": "<path d=\"M12 6a7 7 0 0 0-9-2v15a7 7 0 0 1 9 2 7 7 0 0 1 9-2V4a7 7 0 0 0-9 2v15\"/>", "arrow": "<path d=\"m9 18 6-6-6-6\"/>", "edit": "<path d=\"m15 5 4 4M4 20l4-1L20 7a2 2 0 0 0-4-4L4 15z\"/>"};
function uiIcon(k){return `<svg class="ui344-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_ICONS[k]||UI_ICONS.profile}</svg>`;}
  function home(){
    return `${header()}<main class="home-wrap home344">
      <div class="home344-heading"><div><span class="h344-kicker">OYUN MERKEZİ</span><h1>Masaya hoş geldin<span>.</span></h1></div><button type="button" class="h344-head-icon" data-action="n-notes" aria-label="Bildirim merkezi">🔔<i data-n-count hidden></i></button></div>
      <section class="home344-account" aria-label="Oyuncu hesabı"><button type="button" class="home342-account-main" data-action="social" data-tab="profile"><span class="h344-avatar" data-home-avatar>♠</span><span><small>OYUNCU PROFİLİ</small><strong data-social-account>Giriş yap / Hesap oluştur</strong><small data-social-status>Misafir olarak da oynayabilirsin</small></span><b>${uiIcon('arrow')}</b></button><div class="h344-stats" data-home-stats hidden><div><strong data-home-matches>—</strong><small>Maç</small></div><div><strong data-home-wins>—</strong><small>Galibiyet</small></div><div><strong data-home-rate>—</strong><small>Kazanma</small></div></div></section>
      <section class="h344-play"><div class="h344-play-copy"><span class="h344-kicker">ÖZEL MASALAR</span><h2>Oyun zamanı.</h2><p>2–4 oyuncu · Canlı iskambil</p></div>${decorCards()}</section>
      <section class="entry-grid h344-modes"><details class="home344-mode home344-create"><summary><span class="mode-icon">${uiIcon('create')}</span><span><strong>Oda oluştur</strong><small>Arkadaşlarınla veya botlarla</small></span><span class="mode-arrow">${uiIcon('arrow')}</span></summary><form id="create-form" class="entry-card main-entry">
          
          <label for="create-name">Oyuncu adın</label><input id="create-name" name="name" maxlength="20" minlength="2" autocomplete="nickname" placeholder="Örn. Tolga" value="${escapeHTML(app.name)}" required />
          <button class="primary-btn" type="submit" ${app.busy?'disabled':''}>${app.busy?'İşleniyor...':'Odayı Oluştur'} <span>→</span></button>
        </form>
        </details><details class="home344-mode home344-join" ${app.joinCode?'open':''}><summary><span class="mode-icon">${uiIcon('join')}</span><span><strong>Odaya katıl</strong><small>6 haneli oda koduyla</small></span><span class="mode-arrow">${uiIcon('arrow')}</span></summary><form id="join-form" class="entry-card">
          
          <label for="join-name">Oyuncu adın</label><input id="join-name" name="name" maxlength="20" minlength="2" autocomplete="nickname" placeholder="Örn. Mert" value="${escapeHTML(app.name)}" required />
          <label for="join-code">Oda kodu</label><input id="join-code" name="code" maxlength="6" minlength="6" inputmode="numeric" pattern="[0-9]{6}" placeholder="000000" value="${escapeHTML(app.joinCode)}" required />
          <button class="secondary-btn" type="submit" ${app.busy?'disabled':''}>Odaya Gir <span>→</span></button>
        </form>
      </details></section>
      <section id="n360-home-friends" class="n360-home-friends"></section><div class="h344-section-title"><h2>Sosyal merkez</h2><small>Arkadaşlarınla bağlantıda kal</small></div>
      <section class="h344-social-grid">${[['friends','Arkadaşlar','Oyuncu ara ve davet et'],['groups','Gruplar','Özel arkadaş toplulukları'],['history','Kariyer','Maçların ve rekorların'],['invites','Davetler','Gelen oyun davetleri']].map(([tab,title,desc])=>`<button type="button" data-action="social" data-tab="${tab}"><span class="h344-social-icon">${uiIcon(tab)}</span><span><strong>${title}</strong><small>${desc}</small></span>${tab==='invites'?'<i data-social-count hidden></i>':tab==='friends'?'<i data-social-friend-count hidden></i>':''}</button>`).join('')}</section>
      ${!configured?`<div class="setup-notice"><strong>⚙️ Kurulum gerekli</strong><span>Canlı oyun için <code>supabase.sql</code> dosyasını çalıştırıp <code>config.js</code> içine Supabase URL ve publishable/anon anahtarını ekle. Bu sırada tasarımı önizleyebilirsin.</span></div>`:''}
      
      <div class="h344-help"><button type="button" data-action="n-news">V3.6.0 · Yenilikler ${uiIcon('arrow')}</button><button type="button" data-action="rules">${uiIcon('rules')} Oyun kuralları</button><button type="button" data-action="preview">Örnek oyun masasını gör ${uiIcon('arrow')}</button></div>
      <nav class="h344-bottom" aria-label="Ana menü">${[['home','Ana sayfa'],['friends','Arkadaşlar'],['groups','Gruplar'],['history','Kariyer'],['profile','Profil']].map(([k,t])=>`<button type="button" data-action="${k==='home'?'home':'social'}" data-tab="${k}" ${k==='home'?'aria-current="page"':''}>${uiIcon(k)}<span>${t}</span></button>`).join('')}</nav>
    </main>`;
  }
  function waiting(){
    const r=app.room, n=r.players.length;
    return `${header()}<main class="waiting-wrap"><div class="waiting-banner"><span class="eyebrow">✦ ÖZEL ODA HAZIR</span><h1>ARKADAŞLARINI DAVET ET</h1><p>En az 2 kişi olunca oda sahibi oyunu başlatabilir.</p>
      <div class="room-code-card"><span>ODA KODU</span><strong>${r.code}</strong><button data-action="copy-code" title="Kodu kopyala">⧉ Kopyala</button></div>
      <button class="share-link" data-action="share-room">↗ Davet bağlantısını paylaş</button><button class="secondary-btn" data-action="social">Arkadaşlarını davet et</button>
    </div><div class="waiting-players"><div class="waiting-heading"><h2>Masadaki oyuncular</h2><span>${n} / 4</span></div>
      <div class="waiting-grid">${Array.from({length:4},(_,i)=>{
        const p=r.players[i];
        return `<div class="waiting-slot ${p?'occupied':''}">${p?playerAvatar(p.name,'',p.bot):'<span class="empty-avatar">+</span>'}
          <strong>${p?escapeHTML(p.name):'Oyuncu bekleniyor'}</strong><small>${p?(p.bot?'🤖 '+(p.difficulty==='hard'?'Zor':p.difficulty==='easy'?'Kolay':'Normal')+' Bot':p.id===r.host_id?'♛ Oda Sahibi':'✓ Hazır'):'Boş koltuk'}</small>${p&&p.id!==r.my_id?`<button class="n360-swap" data-seat-target="${i}">Yer değiştir</button>`:''}</div>`;
      }).join('')}</div>
      <div id="n360-swap-requests"></div><section class="round-settings" aria-label="Maçın el sayısı">
        <div class="round-settings-title"><span>🏆 MAÇ AYARLARI</span><strong>${roundTotal(r)} EL</strong></div>
        <p>Kaç el oynayacağınızı seçin. Her el sonunda puanlar toplanır; en az puanı alan maçı kazanır.</p>
        ${isHost()?`<div class="round-presets">${[3,5,10,20].map(n=>`<button type="button" data-rounds="${n}" class="round-preset ${roundTotal(r)===n?'active':''}" ${app.busy?'disabled':''}>${n} El</button>`).join('')}</div>
          <div class="round-custom"><label for="custom-rounds">Özel el sayısı</label><input type="number" id="custom-rounds" min="1" max="50" step="1" value="${roundTotal(r)}" inputmode="numeric"/><button type="button" data-action="custom-rounds" ${app.busy?'disabled':''}>Uygula</button></div>
          <small>1–50 el seçilebilir. Oyun başladıktan sonra el sayısı değiştirilemez.</small>`:
          `<div class="rounds-readonly">Oda sahibi ${roundTotal(r)} el olarak ayarladı.</div>`}
      </section>
      ${isHost()&&n<4?`<section class="bot-settings"><div class="round-settings-title"><span>🤖 BOT EKLE</span><strong>${n}/4</strong></div><p>Eksik koltukları botlarla doldur. Zorluk seviyesini sen seç.</p><div class="bot-controls"><label for="bot-level">Bot zorluğu</label><select id="bot-level"><option value="easy">🟢 Kolay</option><option value="normal" selected>🟡 Normal</option><option value="hard">🔴 Zor</option></select><button type="button" class="secondary-btn" data-action="add-bot" ${app.busy?'disabled':''}>+ Bot Ekle</button></div></section>`:''}
      ${isHost()?`<button data-action="start" class="primary-btn start-button" ${n<2||app.busy?'disabled':''}>${n<2?'En az 2 oyuncu bekleniyor':`${roundTotal(r)} Ellik Maçı Başlat`} <span>→</span></button>`:
      `<div class="waiting-hint"><span class="small-spinner"></span> Oda sahibi oyunu başlatınca masa açılacak.</div>`}
      <p class="waiting-caption">Her el 7 kartla başlar. İlk kart sinek ♣ olmalıdır. El sayısını oda sahibi belirler.</p>
    </div></main>`;
  }
  function recordMove(r){
    const key=r.code+':'+roundNo(r);
    if(app.movesRound!==key || r.status==='lobby') {app.moves=[];app.movesRound=key;}
    if(!r.last_action || r.status==='lobby') return;
    const fingerprint=JSON.stringify([r.last_action,r.turn,r.top_card?.id,r.deck_count,r.penalty,r.direction,r.players.map(p=>[p.id,p.count]),r.status]);
    if(app.moves[0]?.key===fingerprint)return;
    app.moves.unshift({key:fingerprint,text:r.last_action});
    app.moves=app.moves.slice(0,12);
  }
  function movesPanel(r){
    const rows=app.moves.length?app.moves.map(m=>m.text):[r.last_action||'Oyun başlamak üzere.'];
    return `<div class="live-moves"><button type="button" class="moves-toggle" data-action="toggle-moves" aria-expanded="${app.movesOpen}"><span>↶ <b>Son hamle</b></span><span class="move-latest">${escapeHTML(rows[0])}</span><span aria-hidden="true">${app.movesOpen?'−':'+'}</span></button>${app.movesOpen?`<div class="moves-list"><small>Bu cihazın gördüğü son hamleler</small>${rows.map(x=>`<p>${escapeHTML(x)}</p>`).join('')}</div>`:''}</div>`;
  }
  function playerSeat(p,position){
    return `<div data-voice-player="${escapeHTML(p.id)}" class="player-seat seat-${position} ${p.count===1?'seat-last':''} ${app.room.turn===p.id&&app.room.status==='playing'?'seat-turn':''}">
      <div class="seat-info">${playerAvatar(p.name,'',p.bot)}<span class="seat-text"><strong>${escapeHTML(p.name)}</strong><small>${p.count} kart ${app.room.host_id===p.id?'· ♛':''} ${p.count===1?'<em class="last-card-alert">SON KART!</em>':''}</small>${app.room.turn===p.id&&app.room.status==='playing'?'<span class="seat-thinking">● Sıra onda</span>':''}</span></div>
      ${cardBacks(p.count)}
    </div>`;
  }
  function game(){
    const r=app.room, mine=r.players.find(isMe)||{name:'Sen',count:0};
    const seats=relativeSeats(r).map(({player,position})=>playerSeat(player,position)).join('');
    const ownTurn=myTurn(), penalty=r.penalty>0;
    const options=(r.hand||[]).map(c=>({...c,legal:canPlay(c)}));
    options.sort((a,b)=>a.s.localeCompare(b.s) || RANK_ORDER.indexOf(a.r)-RANK_ORDER.indexOf(b.r));
    const eligible=options.some(c=>c.legal);
    const selectedCard=findSelected();
    const top=getTop();
    const dynamicSuit=r.active_suit&&r.active_suit!==top?.s;
    const turnText=r.status==='finished'?`${escapeHTML(byName(r.winner_id))} ${roundNo(r)}. eli kazandı!`:
       ownTurn?((r.opening_club||r.my_first_turn)?'İlk tur: yalnızca normal sinek ♣':r.ace_chain?'As serisi: aynı tür veya başka As':penalty?`7 cezası: +${r.penalty} kart — 7 at veya çek.`:'Uygun kartı seç ve oyna'):
       `Sıra ${escapeHTML(byName(r.turn))} oyuncusunda`;
    const drawTitle=(r.opening_club||r.my_first_turn)?'Sinek Bulana Kadar Çek':penalty?`${r.penalty} Kart Çek`:'Kart Çek';
    const waitingText=r.status==='finished'?'El tamamlandı':ownTurn?'SIRA SENDE':`${escapeHTML(byName(r.turn))} oynuyor`;
    const hint=ownTurn?(selectedCard?`Seçilen: ${escapeHTML(cardName(selectedCard))}`:r.opening_club||r.my_first_turn?'İlk tur: yalnızca normal sinek oynanabilir.':penalty?`7 at veya ${r.penalty} kart çek.`:r.ace_chain?'As serisi: aynı tür veya başka As.':eligible?`${suit(r.active_suit).name}, ${escapeHTML(rankName(top?.r||''))} veya Vale oynanabilir.`:'Uygun kart yok, kart çek.'):'Sıranı bekle.';
    return `<header class="mobile-game-header"><div class="compact-brand"><span>♠</span><div>PİS 7’Lİ<small>${app.preview?'ÖNİZLEME':'ONLINE'}</small></div></div><button class="room-chip" data-action="copy-code" title="Oda kodunu kopyala">ODA ${escapeHTML(r.code)} ⧉</button><span class="round-chip">${roundNo(r)} / ${roundTotal(r)} EL</span><button class="game-icon" data-action="settings" aria-label="Ayarlar" title="Ayarlar">⚙</button></header><main class="game-main premium330 ${app.preview?'is-preview':''} ${motionEnabled()?'':'motion-off'}">
      <section class="game-column">
        ${tableRanking(r)}
        <div class="table-shell ${app.effect?.style==='penalty'&&motionEnabled()?'penalty-shake':''}"><div class="felt-table"><div class="felt-emblem">♠ ♣</div>
          ${seats}
          <div class="table-direction">${r.direction===1?'↻ Saat yönü':'↺ Ters yön'}</div>
          ${tableEffect()}
          <div class="middle-area">
            <div class="pile-group"><button ${ownTurn&&!app.preview&&canDraw()&&!app.busy?'data-action="draw"':''} class="deck-stack ${ownTurn&&canDraw()?'pile-ready':''}" type="button" title="Kart çek" ${ownTurn&&!app.preview&&canDraw()&&!app.busy?'':'disabled'}><span class="back-pattern">♠</span></button><span class="pile-label">DESTE · <b>${r.deck_count}</b></span></div>
            <div class="played-group main-played-card"><span class="current-card-title">AKTİF KART</span>${top?cardHTML(top):''}<span class="pile-label">${top?escapeHTML(cardName(top)):'YERDEKİ KART'}</span>${dynamicSuit?`<div class="chosen-suit ${suit(r.active_suit).color}">SEÇİLEN: ${suit(r.active_suit).symbol} ${suit(r.active_suit).name}</div>`:''}</div>
          </div>
          ${penalty?`<div class="penalty-chip n360-penalty" data-level="${Math.min(4,Math.ceil(Number(r.penalty)/3))}">+${Number(r.penalty)} KART CEZASI</div>`:''}
          <div data-voice-player="${escapeHTML(r.my_id)}" class="my-seat-info ${ownTurn?'my-seat-active':''}">${playerAvatar(mine.name)}<span><strong>${escapeHTML(mine.name)} ${mine.name==='Sen'?'':'<span>(Sen)</span>'}</strong><small>${r.hand.length} kart ${r.hand.length===1?'<em class="last-card-alert">SON KART!</em>':''}</small></span><i>${ownTurn?'● SIRA SENDE':''}</i></div>
        </div></div>
        <div class="compact-turn ${ownTurn?'is-your-turn':''}" role="status"><strong>${waitingText}</strong><span>${hint}</span></div>
        <div class="hand-zone"><div class="hand-heading"><span>ELİNDEKİ KARTLAR <b>${r.hand.length}</b></span><small>${ownTurn?`Oynanabilir: ${options.filter(c=>c.legal).length}`:'Sıranı bekle'}</small></div>
          <div class="my-hand ${options.length<=7?'fit-hand':''}" style="--hand-width:calc(${100/Math.max(1,options.length)}% - 4px)" role="group" aria-label="Elindeki kartlar">${options.map(c=>cardHTML(c,{selectable:!app.preview,selected:app.selected===c.id,legal:ownTurn&&c.legal,disabled:!ownTurn||!c.legal})).join('')||'<div class="empty-hand">Elinde kart kalmadı.</div>'}</div>
          <div class="action-bar ${r.drawn&&ownTurn?'has-pass':''}">
            <button class="draw-btn" type="button" data-action="draw" ${!ownTurn||!canDraw()||app.busy||app.preview?'disabled':''}>▣ <span>${drawTitle}</span></button>
            <button class="play-btn" data-action="play" ${!ownTurn||!selectedCard||!canPlay(selectedCard)||app.busy||app.preview?'disabled':''}>▶ <span>Kartı Oyna</span></button>
            ${r.drawn&&ownTurn?`<button class="pass-btn" data-action="pass" ${app.busy||app.preview?'disabled':''}>Pas Geç</button>`:''}
          </div>
        </div>
        <nav class="game-bottom ${app.preview?'':'voice-enabled chat-enabled'}" aria-label="Oyun menüsü">${app.preview?'':'<button type="button" data-voice-open aria-label="Sesli sohbet"><span class="voice-nav-icon" aria-hidden="true">♩</span><span>Sesli sohbet</span></button><button type="button" data-chat-open aria-label="Masa mesajları"><span class="chat-nav-icon" aria-hidden="true">✉</span><span>Mesajlar</span><b class="chat-unread" hidden></b></button>'}<button data-action="show-moves">↶ <span>Hamleler</span></button><button data-action="rules">ⓘ <span>Kurallar</span></button><button data-action="show-stats">▥ <span>İstatistik</span></button><button data-action="${app.preview?'close-preview':'leave'}">⇥ <span>${app.preview?'Çık':'Ayrıl'}</span></button></nav>
      </section>
      ${r.status==='finished'?`<div class="winner-overlay"><div class="winner-panel score-finish ${r.winner_id===r.my_id?'victory330':''}"><div class="winner-cup">🏆</div>${r.winner_id===r.my_id&&motionEnabled()?`<div class="p7-confetti" aria-hidden="true">${Array.from({length:16},(_,i)=>`<i style="--x:${(i*47)%100}%;--d:${(i%5)*.07}s;--c:${['#efc66d','#67db9d','#e88d75','#f7ead0'][i%4]}"></i>`).join('')}</div>`:''}
        ${(()=>{const h=finishHistory(r),m=finishMultiplier(r),total=Number(h.finish_drawn_total ?? r.seven_finish_drawn)||0;return (m>1||total>0)?`<div class="seven-finish-alert"><strong>${m>1?'×'+m+' CEZA!':'EL SONU KART CEZASI'}</strong><span>Rakiplere toplam ${total} kart çektirildi.${m>1?' Aynı çarpan tüm rakiplere uygulandı.':''}</span></div>`:'';})()}
        <span class="finish-kicker">${r.match_complete?`${roundTotal(r)} ELLİK MAÇ TAMAMLANDI`:`${roundNo(r)}. EL TAMAMLANDI`}</span>
        <h2>${r.match_complete?(()=>{const sorted=standings(r),leaders=sorted.filter(p=>score(r,p.id)===score(r,sorted[0].id));return leaders.length>1?`BERABERE: ${leaders.map(p=>escapeHTML(p.name)).join(' & ')}`:`${escapeHTML(sorted[0].name)} MAÇI KAZANDI!`;})():r.winner_id===r.my_id?'BU ELİ KAZANDIN!':`${escapeHTML(byName(r.winner_id))} ELİ KAZANDI!`}</h2>
        <p>${r.match_complete?'Maç bitti! Toplamda en az ceza puanı alan kazanır.':'El sonu puanları hesaplandı. Oda sahibi sıradaki eli başlatabilir.'}</p>
        <div class="finish-table"><div class="finish-table-title"><span>OYUNCU</span><span>EL / TOPLAM PUAN</span></div>${scoreRows(r,true)}</div>
        ${penaltyDetails(r)}
        ${r.match_complete?matchTitles(r):''}
        ${(()=>{const badges=achievements(r).filter(b=>b.round===roundNo(r));return badges.length?`<div class="finish-badges"><strong>🏅 BU ELİN ROZETLERİ</strong>${badges.map(b=>`<div><span>${b.icon}</span><span><b>${escapeHTML(b.name)}</b><small>${escapeHTML(byName(b.who))}</small></span></div>`).join('')}</div>`:'';})()}
        ${isHost()&&!app.preview?`<button class="primary-btn" data-action="start">${r.match_complete?'Yeni Maç Başlat ↻':`${roundNo(r)+1}. Ele Geç →`}</button>`:
        `<div class="waiting-hint">${app.preview?'':'Oda sahibinin devam etmesi bekleniyor.'}</div>`}
        <button class="secondary-btn" data-action="${app.preview?'close-preview':'leave'}">${app.preview?'Önizlemeden Çık':'Odadan Ayrıl'}</button></div></div>`:''}
    </main>`;
  }
  function matchTitles(r){
    const players=r.players||[], history=r.history||[];
    if(!players.length||!history.length) return '';
    const rows=[];
    function award(icon,label,values){
      const available=players.filter(p=>Number.isFinite(values[p.id]));
      if(!available.length) return;
      const max=Math.max(...available.map(p=>values[p.id]));
      if(max<=0 && label!=='Masanın Kralı') return;
      const winners=available.filter(p=>values[p.id]===max);
      rows.push(`<div><span>${icon}</span><span><b>${label}</b><small>${winners.map(p=>escapeHTML(p.name)).join(' · ')}</small></span></div>`);
    }
    const wins={}, worst={}, rank={};
    const highest=Math.max(...players.map(p=>score(r,p.id)));
    players.forEach(p=>{wins[p.id]=history.filter(h=>h.winner_id===p.id).length;worst[p.id]=Math.max(0,...history.map(h=>Number(h.points?.[p.id])||0));rank[p.id]=highest-score(r,p.id)+1;});
    award('👑','Masanın Kralı',rank);award('🏆','El Ustası',wins);award('💣','Ceza Rekortmeni',worst);
    if(r.match_stats?.complete){
      const drawn={},sevens={},slow={};players.forEach(p=>{const a=r.match_stats.players?.[p.id]||{};drawn[p.id]=Number(a.drawn)||0;sevens[p.id]=Number(a.sevens)||0;if(a.turns>0)slow[p.id]=Math.round(Number(a.ms)/Number(a.turns));});
      award('🧲','Kart Mıknatısı',drawn);award('😈','Yedili Belası',sevens);award('🐌','Ağır Çekim',slow);
    }
    return `<div class="finish-badges match-titles"><strong>🏅 MAÇ SONU UNVANLARI</strong>${rows.join('')}</div>`;
  }
  function extraPanel(){
    const r=app.room; if(!r||!app.panel)return '';
    let title='',content='';
    if(app.panel==='settings'){
      title='Masa ayarları';content=`<div class="settings-list">${[['sound','Ses',app.sound],['vibration','Titreşim (desteklenen cihazlarda)',app.vibration],['animation','Animasyonlar',app.animation]].map(([key,label,on])=>`<button data-action="${key}" role="switch" aria-checked="${on}"><span>${label}</span><b>${on?'Açık':'Kapalı'}</b></button>`).join('')}</div><p>iPhone Safari titreşimi desteklemeyebilir.</p><button class="secondary-btn" data-action="share-room">Davet bağlantısını paylaş</button><button class="secondary-btn" data-action="social">Profil ve Arkadaşlar</button>`;
    }else if(app.panel==='moves'){
      title='Hamle geçmişi';const rows=Array.isArray(r.move_log)?[...r.move_log].reverse().map(m=>m.text):app.moves.map(m=>m.text);
      content=`<p>${Array.isArray(r.move_log)?'Sunucudaki son hamleler':'Bu cihazın gördüğü son hamleler'}</p><div class="moves-list">${(rows.length?rows:[r.last_action||'Henüz hamle yok.']).map(x=>`<p>${escapeHTML(x)}</p>`).join('')}</div>`;
    }else{
      title='Maç istatistikleri';content=`<div class="score-rows">${scoreRows(r)}</div>${historyHTML(r)}${badgePanel(r)}${r.match_complete?matchTitles(r):''}`;
      if(r.match_stats?.complete) content+=`<div class="stat-list">${r.players.map(p=>{const a=r.match_stats.players?.[p.id]||{};return `<div><b>${escapeHTML(p.name)}</b><small>${Number(a.drawn)||0} çekilen · ${Number(a.sevens)||0} atılan 7 · ${a.turns?Math.round(a.ms/a.turns/1000)+' sn ort. sıra':'—'}</small></div>`;}).join('')}</div>`;
      else content+='<p>Ayrıntılı istatistikler yeni maçta, sunucu güncellemesi etkinse kaydedilir.</p>';
    }
    return `<div class="modal-backdrop" data-action="close-extra"><div class="modal-card extra-modal" role="dialog" aria-modal="true" aria-label="${title}"><div class="modal-title"><h2>${title}</h2><button data-action="close-extra" aria-label="Kapat">✕</button></div>${content}</div></div>`;
  }
  // Animasyonlar sadece doğrulanmış sunucu değişimlerinden türetilir; oyun durumuna dokunmaz.
  function animateCard(from,to,card,delay=0){
    if(!motionEnabled()||!from||!to||document.hidden)return;
    const node=document.createElement('div');node.className='flying-card';
    node.innerHTML=card?`<b>${escapeHTML(card.r)}</b><span>${suit(card.s).symbol}</span>`:'<span>♠</span>';
    node.classList.toggle('face',!!card);node.classList.toggle('red',card&&suit(card.s).color==='red');
    Object.assign(node.style,{left:from.left+from.width/2-20+'px',top:from.top+from.height/2-29+'px'});document.body.append(node);
    const a=node.animate([{transform:'translate(0,0) rotate(-9deg)',opacity:1},{transform:`translate(${to.left+to.width/2-from.left-from.width/2}px,${to.top+to.height/2-from.top-from.height/2}px) rotate(6deg)`,opacity:1,offset:.85},{transform:`translate(${to.left+to.width/2-from.left-from.width/2}px,${to.top+to.height/2-from.top-from.height/2}px)`,opacity:0}],{duration:330,delay,fill:'both',easing:'ease-out'});
    a.onfinish=()=>node.remove();a.oncancel=()=>node.remove();
  }
  function animateChange(previous,data,old){
    if(!previous||previous.code!==data.code||previous.status!=='playing'||data.status!=='playing'||roundNo(previous)!==roundNo(data)||!motionEnabled())return;
    const rect=sel=>root.querySelector(sel)?.getBoundingClientRect();
    const oldHand=previous.hand||[],newHand=data.hand||[];
    const added=newHand.filter(c=>!oldHand.some(o=>o.id===c.id));
    if(added.length){for(let i=0;i<Math.min(added.length,5);i++)animateCard(old.deck,rect('.my-hand'),null,i*70);}
    for(const {player,position} of relativeSeats(data)){const before=previous.players.find(p=>p.id===player.id);const count=before?Number(player.count)-Number(before.count):0;if(count>0){for(let i=0;i<Math.min(count,3);i++)animateCard(old.deck,rect('.seat-'+position),null,i*70);}}
    if(previous.top_card?.id!==data.top_card?.id){
      const source=previous.turn===previous.my_id?old.hand:old.active;
      animateCard(source,rect('.main-played-card .card-face'),data.top_card);
    }
  }
  function rulesModal(){
    return `<div class="modal-backdrop" data-action="close-modal"><div class="modal-card" role="dialog" aria-modal="true" aria-label="Oyun kuralları"><div class="modal-title"><h2>🃏 Oyun Kuralları</h2><button data-action="close-modal" aria-label="Kapat">✕</button></div>
      <p>2–4 oyuncu; 52 kartlık deste. Her el herkes 7 kartla başlar. Oda sahibi 1–50 el seçebilir.</p>
      <ul><li><b>Her oyuncunun ilk sırası:</b> Her elin ilk turunda herkes yalnızca özel olmayan sinek ♣ atabilir (sinek 7, 10, As, Vale yasak). Uygun sinek yoksa bulana kadar çeker. Sonraki sıralarda aynı tür veya aynı değer atılır.</li>
        <li><b>7:</b> Sonraki oyuncuya +3 kart. Üst üste 7 atılırsa ceza +6, +9, +12 olarak birikir. Ceza çekilince sıra sende kalır; uygun kart oynayabilir veya pas geçebilirsin.</li>
        <li><b>Vale (J):</b> Oyuncu sinek ♣, karo ♦, kupa ♥ veya maça ♠ seçer.</li>
        <li><b>As (A):</b> As'ı atan kişi yeniden oynar. Son As'ın türünden bir kart veya başka herhangi bir As atabilir. Kart yoksa 1 çeker; uygunsa oynar, değilse sıra geçer.</li>
        <li><b>10:</b> Oyun yönünü tersine çevirir.</li>
        <li><b>Normal tur:</b> Kendi sırasında kart çekme her zaman açıktır. Çekilen kart uygunsa oynanabilir veya pas geçilebilir; uygun değilse sıra geçer.</li>
        <li><b>Elin bitişi:</b> As dışındaki son kartını atan oyuncu eli kazanır. Son kart As ise otomatik bir kart çekilir; uygunsa oynanabilir, değilse sıra geçer. Tekrar As atılırsa yeniden kart çekilir.</li>
        <li><b>Puan:</b> Eli bitiren 0 puan alır. Normal ve 10 ile bitiş ×1, Vale ×2, kesintisiz 1–4 adet 7 ile bitiş ×3, ×6, ×9, ×12. Tüm bitişlerde her rakip elindeki her 7 için 3 kart çeker; çektiği her yeni 7 yalnızca kendisine 3 kart daha çektirir. Çekimler bitirenden sonraki oyuncudan başlayarak oyun yönünde tamamlanır. Deste tükenirse son masa kartı hariç ortaya atılan kartlar karıştırılır. Sonra eldeki kartlar toplanır ve aynı bitiş çarpanı tüm rakiplere uygulanır. Kart puanları: As=1, 2–6 ve 8–10 kendi değeri, 7=21, Vale=11, Kız=12, Papaz=13.</li>
        <li><b>Maç sonucu:</b> Seçilen tüm eller bitince toplam ceza puanı en düşük olan kazanır. Eşitlik varsa beraberlik olur.</li>
      </ul><p class="rules-note">Son kart uyarısı otomatik yapılır. Oda sahibi maç başlamadan önce 3, 5, 10, 20 veya özel el sayısı seçebilir.</p>
      <button class="primary-btn" data-action="close-modal">Anladım</button></div></div>`;
  }
  function suitModal(){
    return `<div class="modal-backdrop"><div class="modal-card suit-card" role="dialog" aria-modal="true" aria-label="Vale türü seç"><div class="modal-title"><h2>Vale — Tür Seç</h2><button data-action="cancel-suit" aria-label="Kapat">✕</button></div>
      <p>Sonraki oyuncu hangi türden kart oynasın?</p><div class="suit-grid">${Object.entries(SUITS).map(([key,v])=>`<button data-suit="${key}" class="pick-suit ${v.color}"><b>${v.symbol}</b><span>${v.name}</span></button>`).join('')}</div>
    </div></div>`;
  }
  // Mobil tarayıcı çubukları açılıp kapandığında gerçek görünür alanı kullan.
  function syncGameViewport(){
    if(!document.documentElement.classList.contains('p7-game-locked')) return;
    const vv=window.visualViewport;
    const h=Math.floor(vv && vv.scale<=1.02 ? vv.height : window.innerHeight);
    if(h>0){
      root.style.setProperty('--p7-visible-height',`${h}px`);
      root.classList.toggle('p7-short',h<680);
      root.classList.toggle('p7-tiny',h<590);
    }
  }
  window.addEventListener('resize',syncGameViewport,{passive:true});
  window.visualViewport?.addEventListener('resize',syncGameViewport,{passive:true});
  function render(){
    let body = app.screen==='home' ? home() : app.screen==='room'&&app.room ?
      (app.room.status==='lobby' ? waiting() : game()) : `${header()}<div class="load-screen"><span class="small-spinner"></span> Odaya bağlanılıyor...</div>`;
    const inGame=app.screen==='room'&&!!app.room&&app.room.status!=='lobby';
    const lockGame=inGame && window.matchMedia('(max-width: 650px)').matches;
    const entering=lockGame&&!document.documentElement.classList.contains('p7-game-locked');
    if(entering && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.body.classList.toggle('game330',inGame);
    document.documentElement.classList.toggle('p7-game-locked',lockGame);
    if(lockGame){syncGameViewport();if(entering){window.scrollTo(0,0);root.scrollTop=0;}}
    else{root.style.removeProperty('--p7-visible-height');root.classList.remove('p7-short','p7-tiny');}
    document.body.classList.toggle('no-motion330',!motionEnabled());
    if(app.panel) body+=extraPanel();
    if(app.rulesOpen) body+=rulesModal();
    if(app.suitPicker) body+=suitModal();
    const panelScroll=root.querySelector('.extra-modal')?.scrollTop;
    const oldWinner=root.querySelector('.winner-panel');
    const winnerScroll=oldWinner?.scrollTop;
    const oldHand=root.querySelector('.my-hand');
    const handLeft=oldHand ? oldHand.scrollLeft : null;
    const handWasAtEnd=oldHand ? oldHand.scrollLeft + oldHand.clientWidth >= oldHand.scrollWidth-3 : false;
    if(app.error && app.screen==='room' && app.room?.status==='lobby'){
      body += `<aside class="p7-start-error" role="alert"><strong>⚠️ Maç başlatılamadı</strong><p>${escapeHTML(app.error)}</p><button type="button" data-action="retry-start">Tekrar dene</button><button type="button" data-action="dismiss-error">Kapat</button></aside>`;
    }
    // Keep open room forms and unfinished input when a home render is triggered.
    const homeDraft=app.screen==='home'&&root.querySelector('.home344') ? {
      createOpen:root.querySelector('.home344-create')?.open,
      joinOpen:root.querySelector('.home344-join')?.open,
      fields:['create-name','join-name','join-code'].map(id=>{const el=root.querySelector('#'+id);return [id,el?.value,el?.dataset.autoname];})
    }:null;
    root.innerHTML=body;
    if(homeDraft){
      const createForm=root.querySelector('.home344-create'),joinForm=root.querySelector('.home344-join');
      if(createForm)createForm.open=homeDraft.createOpen;
      if(joinForm)joinForm.open=homeDraft.joinOpen;
      for(const [id,value,auto] of homeDraft.fields){const el=root.querySelector('#'+id);if(el&&value!==undefined){el.value=value;if(auto!==undefined)el.dataset.autoname=auto;}}
    }
    window.P7Social?.updateHome?.();
    window.P7Connection382?.sync(app.room&&!app.preview?{code:app.code,token:app.token,changed:()=>refresh(),notice:m=>showToast(m,true),removed:()=>{const code=app.code;if(!code)return;localStorage.removeItem(storageFor(code));if(localStorage.getItem('p7_last_room')===code)localStorage.removeItem('p7_last_room');cleanupConnection();resetRoom();showToast('Bağlantı süren dolduğu için masadan çıkarıldın.',true);}}:null);
    window.P7Next?.sync(app.room&&!app.preview?{code:app.code,token:app.token,id:app.room.my_id,players:app.room.players,status:app.room.status}:null);
    window.P7Fun?.sync(app.screen==='room'&&app.room&&!app.preview?{code:app.code,token:app.token,id:app.room.my_id,status:app.room.status}:null);
    window.P7Voice?.syncRoom(app.screen==='room' && app.room && !app.preview ? {code:app.code,token:app.token,id:app.room.my_id,players:app.room.players,status:app.room.status} : null);
    window.P7TableChat?.syncRoom(app.screen==='room' && app.room && !app.preview ? {code:app.code,token:app.token,id:app.room.my_id,players:app.room.players,status:app.room.status} : null);
    if(entering){
      window.scrollTo(0,0);
      root.querySelector('.game-main')?.scrollTo(0,0);
      requestAnimationFrame(()=>{if(document.documentElement.classList.contains('p7-game-locked')){window.scrollTo(0,0);syncGameViewport();}});
    }
    if(panelScroll!=null&&root.querySelector('.extra-modal'))root.querySelector('.extra-modal').scrollTop=panelScroll;
    const newWinner=root.querySelector('.winner-panel');
    if(newWinner && winnerScroll!=null) newWinner.scrollTop=winnerScroll;
    const newHand=root.querySelector('.my-hand');
    if(newHand && handLeft !== null){
      newHand.scrollLeft=handWasAtEnd ? newHand.scrollWidth-newHand.clientWidth : handLeft;
    }
  }

  async function rpc(name,args){
    if(!client) throw new Error('Önce Supabase kurulumunu tamamla (README.md).');
    const started=performance.now(); const {data,error}=await client.rpc(name,args);
    if(name==='p7_get_room')window.P7Next?.network(!error,Math.round(performance.now()-started));
    if(error) throw new Error(errorMessage(error));
    return data;
  }
  function updateRoom(data){
    if (!data || !data.code || app.preview) return;
    const updated=Date.parse(data.updated_at||'') || 0;
    if (app.room && data.code===app.room.code && updated < lastSnapshot) return;
    const previous=app.room;
    // Aynı durumun tekrar gelmesi animasyonları yeniden başlatmaz.
    if(previous && previous.code===data.code && updated && updated===lastSnapshot && JSON.stringify(previous)===JSON.stringify(data)){scheduleBot();return;}
    const rect=sel=>root.querySelector(sel)?.getBoundingClientRect();
    const old={deck:rect('.deck-stack'),hand:rect('.my-hand'),active:rect('.seat-turn')};
    const wasMyTurn=myTurn(), oldStatus=previous?.status;
    app.room=data; app.screen='room'; lastSnapshot=updated;recordMove(data);
    if(previous?.code===data.code && previous.status==='playing' && data.status==='playing' && roundNo(previous)===roundNo(data)){
      const added=Math.max(0,(data.hand||[]).length-(previous.hand||[]).length);
      if(previous.turn===data.my_id && Number(previous.penalty)>0 && !Number(data.penalty) && added>0 && /ceza olarak/i.test(data.last_action||'')){
        triggerEffect('penalty',`+${added} KART!`,'7 cezası çektin');vibrate(added>=9?[80,40,100,50,120]:added>=6?[70,40,100]:70);
      }else if(data.direction!==previous.direction){
        triggerEffect('reverse',data.direction===1?'↻ SAAT YÖNÜ':'↺ TERS YÖN','10 atıldı!');
      }else if(data.top_card?.id!==previous.top_card?.id && data.top_card?.r==='A'){
        triggerEffect('ace','AS SERİSİ','Aynı tür veya başka As');
      }else if(data.top_card?.id!==previous.top_card?.id && data.top_card?.r==='J'){
        triggerEffect('suit',`${suit(data.active_suit).symbol} ${suit(data.active_suit).name.toUpperCase()}`,'Vale ile tür değişti');
      }
    }
    if(data.status==='playing' && roundNo(data)===roundTotal(data) && (!previous || previous.status!=='playing' || roundNo(previous)!==roundNo(data)))triggerEffect('final','FİNAL ELİ!','Maçın son eli başladı!');
    if (!(data.hand||[]).some(c=>c.id===app.selected)) app.selected=null;
    if (!wasMyTurn && myTurn() && oldStatus==='playing'){beep();vibrate(35);}
    if(data.status==='finished'&&oldStatus==='playing'){app.panel=null;app.rulesOpen=false;app.suitPicker=false;if(data.winner_id===data.my_id)vibrate([50,40,80]);}
    render();window.P7Fun?.snapshot(previous,data);animateChange(previous,data,old);scheduleBot();
  }
  async function refresh(){
    if(refreshBusy||app.busy||!app.code||!app.token||app.preview)return;
    refreshBusy=true;
    const code=app.code,token=app.token;
    try{const data=await rpc('p7_get_room',{p_code:code,p_token:token});if(app.code===code&&app.token===token)updateRoom(data);}
    catch(e){if(app.code!==code||app.token!==token)return;if(/bulunamadı|erişim iznin|erişim yok|oyuncu bulunamadı/i.test(e.message)) {localStorage.removeItem(storageFor(code));if(localStorage.getItem('p7_last_room')===code)localStorage.removeItem('p7_last_room');cleanupConnection();resetRoom();showToast(e.message,true);}else window.P7Next?.network(false);}
    finally{refreshBusy=false;}
  }
  function cleanupConnection(){
    if(channel&&client){client.removeChannel(channel).catch(()=>{});channel=null;}
    if(pollTimer){clearInterval(pollTimer);pollTimer=null;}
    if(botTimer){clearTimeout(botTimer);botTimer=null;}
    app.connection='';
  }
  function subscribeRoom(){
    if(!client||app.preview||!app.code) return;
    cleanupConnection();
    channel=client.channel(`pis7li:${app.code}`,{config:{broadcast:{self:false}}});
    channel.on('broadcast',{event:'changed'},()=>refresh()).subscribe(status=>{app.connection=status;});
    pollTimer=setInterval(refresh,3500); // WebSocket koparsa otomatik telafi eder.
  }
  async function announce(){
    if(channel){try{await channel.send({type:'broadcast',event:'changed',payload:{changed:true}});}catch(_){}}
  }
  function roomEntered(data,token){
    app.preview=false; app.code=data.code; app.token=token; app.selected=null;
    localStorage.setItem(storageFor(data.code),token);
    localStorage.setItem('p7_last_room',data.code);
    history.replaceState({},'',`${location.pathname}?oda=${encodeURIComponent(data.code)}`);
    updateRoom(data);subscribeRoom();
  }
  function resetRoom(){
    app.screen='home';app.code=null;app.token=null;app.room=null;app.preview=false;
    app.selected=null;app.suitPicker=false;app.rulesOpen=false;app.busy=false;lastSnapshot=0;
    app.effect=null;app.panel=null;app.moves=[];app.movesRound=null;app.movesOpen=false;clearTimeout(effectTimer);
    history.replaceState({},'',location.pathname);
    render();
  }
  async function busyTask(fn){
    if(app.busy)return;
    app.busy=true;render();
    try{await fn();}catch(e){
      const message=errorMessage(e);
      app.error=message;
      showToast(message,true);
      console.error('[Pis7] İşlem hatası:',e);
    }finally{app.busy=false;render();}
  }
  async function create(name){
    if(!configured) throw new Error('Canlı oyun için önce Supabase ayarlarını tamamla.');
    const token=randomToken();
    const data=await rpc('p7_create_room',{p_name:name,p_token:token});
    try{await window.P7Social?.link(data.code,token);}catch(e){showToast('Profil bağlanamadı: '+e.message,true);}
    localStorage.setItem('p7_name',name);app.name=name;roomEntered(data,token);showToast('Oda açıldı! Kodu arkadaşlarına gönder.');
  }
  async function join(name,code){
    if(!configured) throw new Error('Canlı oyun için önce Supabase ayarlarını tamamla.');
    const token=localStorage.getItem(storageFor(code))||randomToken();
    const data=await rpc('p7_join_room',{p_code:code,p_name:name,p_token:token});
    try{await window.P7Social?.link(data.code,token);}catch(e){showToast('Profil bağlanamadı: '+e.message,true);}
    localStorage.setItem('p7_name',name);app.name=name;roomEntered(data,token);showToast('Odaya katıldın!');
    await announce();
  }
  async function setRounds(count){
    if(!Number.isInteger(count)||count<1||count>50){showToast('El sayısı 1 ile 50 arasında olmalı.',true);return;}
    await busyTask(async()=>{
      const r=await rpc('p7_set_rounds',{p_code:app.code,p_token:app.token,p_rounds:count});
      updateRoom(r);await announce();showToast(`Maç ${count} el olarak ayarlandı.`);
    });
  }
  async function addBot(){
    const difficulty=document.querySelector('#bot-level')?.value||'normal';
    await busyTask(async()=>{
      const r=await rpc('p7_add_bot',{p_code:app.code,p_token:app.token,p_difficulty:difficulty});
      updateRoom(r);await announce();showToast('🤖 '+({easy:'Kolay',normal:'Normal',hard:'Zor'}[difficulty])+' bot masaya katıldı.');
    });
  }
  let botBusy=false, botTimer=null;
  function scheduleBot(){
    clearTimeout(botTimer);
    const r=app.room;
    if(document.hidden||app.preview||!r||r.status!=='playing'||app.busy||botBusy)return;
    const bot=r.players.find(p=>p.id===r.turn&&p.bot);
    if(!bot)return;
    // Yalnızca oda sahibi botları ilerletir. Eşzamanlı çağrılar SQL kilidiyle korunur.
    if(!isHost())return;
    botTimer=setTimeout(async()=>{
      if(document.hidden||botBusy||app.busy||app.room?.turn!==bot.id)return;
      botBusy=true;
      try{const next=await rpc('p7_bot_step',{p_code:app.code,p_token:app.token});updateRoom(next);await announce();}
      catch(e){showToast('Bot hamlesi: '+errorMessage(e),true);}
      finally{botBusy=false;scheduleBot();}
    },950);
  }
  async function move(kind,card=null,suitValue=null){
    if(kind==='start')app.error='';
    await busyTask(async()=>{
      const r=await rpc('p7_move',{p_code:app.code,p_token:app.token,p_kind:kind,p_card_id:card,p_suit:suitValue});
      app.selected=null;app.suitPicker=false;updateRoom(r);await announce();
    });
  }
  async function leave(){
    window.P7Voice?.disconnect();
    if (app.preview){resetRoom();return;}
    const code=app.code,token=app.token;
    await busyTask(async()=>{
      await rpc('p7_leave_room',{p_code:code,p_token:token});
      localStorage.removeItem(storageFor(code));localStorage.removeItem('p7_last_room');
      await announce();cleanupConnection();resetRoom();
    });
  }
  function preview(){
    cleanupConnection();app.preview=true;app.screen='room';app.selected=null;app.moves=[];app.movesRound=null;app.movesOpen=false;
    app.room={code:'482931',status:'playing',my_id:'me',host_id:'mert',players:[
      {id:'mert',name:'Bot 2',bot:true,count:6},{id:'elif',name:'Bot 3',bot:true,count:5},
      {id:'emre',name:'Bot 4',bot:true,count:1},{id:'me',name:app.name||'Sen',count:7}],
      hand:[{id:'S_A',r:'A',s:'S'},{id:'H_A',r:'A',s:'H'},{id:'H_7',r:'7',s:'H'},
        {id:'C_10',r:'10',s:'C'},{id:'C_J',r:'J',s:'C'}, {id:'D_8',r:'8',s:'D'}, {id:'S_K',r:'K',s:'S'}],
      top_card:{id:'C_A',r:'A',s:'C'},active_suit:'C',turn:'me',direction:1,
      penalty:0,ace_chain:true,drawn:false,deck_count:23,winner_id:null,round_no:2,round_total:5,scores:{mert:32,elif:18,emre:45,me:11},opening_club:false,match_complete:false,
      last_points:{},finish_rank:null,finish_multiplier:1,seven_master_id:null,
      history:[{round:1,winner_id:'me',finish_rank:'7',seven_finish:true,finish_multiplier:4,points:{mert:32,elif:18,emre:45,me:0},totals:{mert:32,elif:18,emre:45,me:0}}],
      last_action:'Sen Sinek As attın. Üzerine sinek veya başka bir As atabilirsin.'};
    render();
  }
  async function copyText(str){
    try{
      if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(str);}
      else{const temp=document.createElement('textarea');temp.value=str;document.body.append(temp);temp.select();document.execCommand('copy');temp.remove();}
      showToast('Kopyalandı!');
    }catch(_){showToast('Kopyalanamadı, kodu elle seçebilirsin.',true);}
  }
  async function share(){
    const link=new URL(location.href);link.searchParams.set('oda',app.room?.code||app.code);
    const url=link.toString();
    if(navigator.share){try{await navigator.share({title:"Pis 7'li Online",text:`Oda kodum: ${app.room.code}. Gel oynayalım!`,url});return;}catch(_){}}
    await copyText(url);
  }
  // Tek noktadan olay yönetimi: ekran yenilense bile dinleyiciler kaybolmaz.
  root.addEventListener('submit',(e)=>{
    if(e.target.id==='create-form'){
      e.preventDefault();const name=e.target.elements.name.value.trim();
      if(name.length<2||name.length>20) {showToast('İsmin 2–20 karakter olmalı.',true);return;}
      busyTask(()=>create(name));
    }
    if(e.target.id==='join-form'){
      e.preventDefault();const name=e.target.elements.name.value.trim(),code=e.target.elements.code.value.trim();
      app.joinCode=code;
      if(!/^\d{6}$/.test(code)){showToast('6 haneli oda kodunu gir.',true);return;}
      if(name.length<2||name.length>20){showToast('İsmin 2–20 karakter olmalı.',true);return;}
      busyTask(()=>join(name,code));
    }
  });
  root.addEventListener('click',(e)=>{
    const seatButton=e.target.closest('[data-seat-target]');if(seatButton){e.preventDefault();if(app.room?.status==='lobby')busyTask(async()=>{const result=await rpc('p7n_seat',{p_code:app.code,p_token:app.token,p_target:Number(seatButton.dataset.seatTarget)});updateRoom(await rpc('p7_get_room',{p_code:app.code,p_token:app.token}));await announce();showToast(result==='swapped'?'Koltuk değiştirildi.':'Koltuk değişimi isteği gönderildi.');});return;}
    const roundsButton=e.target.closest('[data-rounds]');
    if(roundsButton){e.preventDefault();if(isHost()&&app.room?.status==='lobby')setRounds(Number(roundsButton.dataset.rounds));return;}
    const suitButton=e.target.closest('[data-suit]');
    if(suitButton){e.preventDefault();const card=findSelected();if(card&&card.r==='J')move('play',card.id,suitButton.dataset.suit);return;}
    const cardButton=e.target.closest('[data-card]');
    if(cardButton){
      if(!myTurn()||app.busy)return;
      const card=app.room.hand.find(c=>c.id===cardButton.dataset.card);
      if(!card||!canPlay(card)){showToast('Bu kart şu anda atılamaz.',true);return;}
      app.selected=app.selected===card.id?null:card.id;render();return;
    }
    const el=e.target.closest('[data-action]');if(!el)return;
    const action=el.dataset.action;
    if(action==='close-modal' && e.target!==el && el.classList.contains('modal-backdrop'))return;
    e.preventDefault();
    if(action==='close-extra'&&e.target!==el&&el.classList.contains('modal-backdrop'))return;
    if(action==='n-notes'){window.P7Next?.open('notes');return;}
    if(action==='n-news'){window.P7Next?.open('news');return;}
    if(action==='social'){window.P7Social?.open(el.dataset.tab||(app.room?'friends':'profile'));return;}
    if(action==='settings'){app.panel='settings';render();}
    if(action==='show-moves'){app.panel='moves';render();}
    if(action==='show-stats'){app.panel='stats';render();}
    if(action==='close-extra'){app.panel=null;render();}
    if(action==='vibration'||action==='animation'){app[action]=!app[action];localStorage.setItem('p7_'+action,app[action]?'on':'off');if(action==='animation'&&!app.animation){app.effect=null;document.querySelectorAll('.flying-card').forEach(n=>n.remove());}render();}
    if(action==='toggle-moves'){app.movesOpen=!app.movesOpen;render();}
    if(action==='rules'){app.rulesOpen=true;render();}
    if(action==='close-modal'){app.rulesOpen=false;render();}
    if(action==='cancel-suit'){app.suitPicker=false;render();}
    if(action==='sound'){app.sound=!app.sound;localStorage.setItem('p7_sound',app.sound?'on':'off');render();}
    if(action==='preview'){preview();}
    if(action==='close-preview'){resetRoom();}
    if(action==='home'){
      if(app.room&&!app.preview)showToast('Odadan ayrılmak için Çıkış düğmesini kullan.');
      else resetRoom();
    }
    if(action==='copy-code')copyText(app.room.code);
    if(action==='share-room')share();
    if(action==='start'||action==='retry-start'){
      if(!isHost()){showToast('Maçı yalnızca oda sahibi başlatabilir.',true);return;}
      if(app.room?.players?.length<2){showToast('Maç için en az iki oyuncu gerekli.',true);return;}
      app.error='';move('start');
    }
    if(action==='dismiss-error'){app.error='';render();}
    if(action==='add-bot')addBot();
    if(action==='custom-rounds'){
      const n=Number(document.querySelector('#custom-rounds')?.value);
      if(!Number.isInteger(n)||n<1||n>50){showToast('1 ile 50 arasında tam sayı gir.',true);return;}
      if(isHost()&&app.room?.status==='lobby')setRounds(n);
    }
    if(action==='draw')move('draw');
    if(action==='pass')move('pass');
    if(action==='play'){
      const card=findSelected();if(!card)return;
      if(card.r==='J'){app.suitPicker=true;render();}else move('play',card.id);
    }
    if(action==='leave'){
      if(confirm('Odadan ayrılmak istiyor musun?'))leave();
    }
  });
  let bootBusy=false,retryBoot=null;
  async function boot(){
    if(bootBusy||app.room||app.busy)return;bootBusy=true;clearTimeout(retryBoot);
    render();
    const candidate=new URLSearchParams(location.search).get('oda') || localStorage.getItem('p7_last_room');
    if(configured&&candidate&&/^\d{6}$/.test(candidate)){
      const token=localStorage.getItem(storageFor(candidate));
      if(token){
        app.screen='loading';render();
        try{const data=await rpc('p7_get_room',{p_code:candidate,p_token:token});roomEntered(data,token);}
        catch(e){if(/bulunamadı|erişim iznin|erişim yok|oyuncu bulunamadı/i.test(e.message)){localStorage.removeItem(storageFor(candidate));if(localStorage.getItem('p7_last_room')===candidate)localStorage.removeItem('p7_last_room');resetRoom();app.joinCode=candidate;render();}else{window.P7Next?.network(false);retryBoot=setTimeout(boot,4500);}}
      }
    }
    bootBusy=false;
  }
  window.addEventListener('online',()=>{if(app.room)refresh();else if(app.screen==='loading')boot();});
  window.addEventListener('visibilitychange',()=>{if(!document.hidden){if(app.room)refresh();else if(app.screen==='loading')boot();}});
  window.P7Game={seatReply:async(id,accept)=>{await rpc('p7n_seat_reply',{p_code:app.code,p_token:app.token,p_from:id,p_accept:accept});await refresh();await announce();},context:()=>app.room&&!app.preview?{code:app.code,status:app.room.status,host:isHost()}: {},create:async name=>{if(app.room||app.busy)throw Error("Mevcut odadan ayrıl.");await create(name);},join:async(name,code)=>{if(app.room||app.busy)throw Error("Mevcut odadan ayrıl.");await join(name,code);}};
  window.P7Connection382?.init(client);
  window.P7Next?.init(client);
  window.P7Fun?.init(client);
  window.P7Voice?.init(client);
  window.P7TableChat?.init(client);
  boot();
})();
