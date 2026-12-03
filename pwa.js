(() => {
  'use strict';
  let promptEvent = null;
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  const mq = window.matchMedia('(display-mode: standalone)');
  function sync() {
    document.documentElement.classList.toggle('p7-installed', standalone());
    const home = document.querySelector('.home344');
    if (!home || standalone() || home.querySelector('.p7-install-card')) return;
    const card = document.createElement('section'); card.className = 'p7-install-card';
    card.innerHTML = `<img src="./p7-icon-192.png" width="48" height="48" alt=""><div><strong>Telefonuna yükle</strong><small>Ana ekrandan tek dokunuşla oyna.</small></div><button type="button" data-p7-install>Yükle <span aria-hidden="true">↓</span></button>`;
    const target = home.querySelector('.h344-help');
    if (target) target.before(card); else home.append(card);
  }
  function guide() {
    if (document.getElementById('p7-install-dialog')) return;
    const d = document.createElement('dialog'); d.id = 'p7-install-dialog';
    const instructions = ios ? ['Oyunu Safari’de aç. WhatsApp içindeki tarayıcıdaysan önce Safari’de aç seçeneğini kullan.','Paylaş simgesine dokun.','Ana Ekrana Ekle seçeneğini seç. Varsa “Web Uygulaması Olarak Aç” seçeneğini açık bırak.','Ekle’ye bas. Ana ekranındaki Pis 7’li simgesinden oyunu aç.'] : android ? ['Oyunu Chrome’da aç.','Sağ üstteki üç nokta menüsüne dokun.','Uygulamayı yükle veya Ana ekrana ekle seçeneğini seç.','Yükle / Ekle ile onayla.'] : ['Chrome veya Edge’de adres çubuğundaki yükleme simgesini ya da tarayıcı menüsündeki uygulama yükleme seçeneğini kullan.','Telefonunda açmak için bu sayfanın adresini telefonuna gönder.'];
    d.innerHTML = `<div class="p7-install-heading"><img src="./p7-icon-192.png" width="58" height="58" alt=""><div><small>PİS 7’Lİ ONLINE</small><h2>Ana ekranına ekle</h2></div></div><p>Mağazaya gerek yok. Oyun ayrı bir uygulama penceresinde açılabilir.</p><ol>${instructions.map(x=>`<li>${x}</li>`).join('')}</ol><p class="p7-install-note">Canlı maç ve sosyal özellikler için internet gerekir. İlk açılışta yeniden giriş yapman gerekebilir.</p><button type="button" data-p7-close>Anladım</button>`;
    document.body.append(d); d.addEventListener('close',()=>d.remove(),{once:true});
    d.querySelector('[data-p7-close]').addEventListener('click',()=>d.close());
    d.showModal();
  }
  window.addEventListener('beforeinstallprompt', e => {e.preventDefault(); promptEvent=e; sync();});
  window.addEventListener('appinstalled', () => {promptEvent=null; document.documentElement.classList.add('p7-install-completed'); document.getElementById('p7-install-dialog')?.close(); sync();});
  mq.addEventListener?.('change',sync);
  document.addEventListener('click', async e => {
    if (!e.target.closest('[data-p7-install]')) return;
    if (standalone()) return;
    if (promptEvent) {
      const event=promptEvent; promptEvent=null;
      try { await event.prompt(); const choice=await event.userChoice; if(choice.outcome==='accepted') document.documentElement.classList.add('p7-install-completed'); }
      catch {guide();} return;
    }
    guide();
  });
  new MutationObserver(sync).observe(document.getElementById('app'),{childList:true,subtree:true});
  sync();
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(err=>console.warn('PWA service worker:',err));
})();
