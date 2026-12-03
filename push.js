/* Notificações push: APK Android (nativo) + Web (Android e iPhone/PWA) */
(function(){
  const VAPID_KEY='BF7YMmcT1V1ejLan8LSrGMXBFBy88KGNHKlrJrszbs2IZnoyP5sauU3ljB7JRI8Mhl8i7Oi0AKYslXkQ0eZWfKE'; /* Firebase > Configurações > Cloud Messaging > Certificados push da Web */
  const WORKER_URL='https://nexi-push.nexidigital-inc.workers.dev'; /* ex.: https://nexi-push.seunome.workers.dev */
  const native=()=>window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform();
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
  let started=false;

  function save(u,token,platform){
    return firebase.firestore().collection('push_tokens').doc(token)
      .set({email:(u.email||'').toLowerCase(),platform,ts:Date.now()}).catch(e=>console.error('push',e));
  }

  /* APK: plugin nativo (o WebView do Android não suporta Web Push) */
  async function initNative(u){
    const P=Capacitor.Plugins.PushNotifications; if(!P)return;
    let p=await P.checkPermissions();
    if(p.receive==='prompt')p=await P.requestPermissions();
    if(p.receive!=='granted')return;
    P.addListener('registration',t=>save(u,t.value,'android'));
    P.addListener('registrationError',e=>console.error('push',e));
    await P.register();
  }

  /* Web: Service Worker + FCM */
  function loadLib(){return new Promise((ok,no)=>{if(firebase.messaging)return ok();const e=document.createElement('script');e.src='https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js';e.onload=ok;e.onerror=no;document.head.append(e)})}
  async function webToken(u){
    await loadLib();
    const reg=await navigator.serviceWorker.register('firebase-messaging-sw.js');
    const m=firebase.messaging();
    const token=await m.getToken({vapidKey:VAPID_KEY,serviceWorkerRegistration:reg});
    if(token)save(u,token,ios?'ios-web':'web');
    m.onMessage(p=>{const n=p.notification||{};reg.showNotification(n.title||'Nexi Gestão',{body:n.body||'',icon:'logo.png'})});
  }

  function webButton(u){
    if(!('Notification' in window)||!('serviceWorker' in navigator))return;
    if(Notification.permission==='granted')return webToken(u);
    if(Notification.permission==='denied')return;
    const b=document.createElement('button');b.type='button';b.textContent='🔔 Notificações';b.className='sm';
    b.onclick=async()=>{
      if(ios&&!standalone)return alert('No iPhone: toque em Compartilhar → "Adicionar à Tela de Início", abra o app pelo ícone e toque aqui de novo.');
      const r=await Notification.requestPermission();
      if(r==='granted'){b.remove();webToken(u)}
    };
    const anchor=document.querySelector('#so');(anchor&&anchor.parentNode)?anchor.parentNode.insertBefore(b,anchor):document.body.append(b);
  }

  /* Avisa o Worker de que algo mudou (ele envia o push aos outros aparelhos) */
  window.nexiNotify=async function(a){try{
    const u=firebase.auth().currentUser;if(!u||WORKER_URL.indexOf('http')!==0)return;
    const token=await u.getIdToken();
    fetch(WORKER_URL,{method:'POST',keepalive:true,headers:{'Content-Type':'text/plain'},body:JSON.stringify({token,mod:a.mod,titulo:a.titulo,texto:a.texto,afEmail:a.afEmail||''})}).catch(()=>{});
  }catch(e){}};

  firebase.auth().onAuthStateChanged(u=>{
    if(!u||started)return;started=true;
    (native()?initNative(u):webButton(u)).catch(e=>console.error('push',e));
  });
})();
