/* Notificações push: APK Android (nativo) + Web (Android e iPhone/PWA) */
(function () {
  const VAPID_KEY = 'BF7YMmcT1V1ejLan8LSrGMXBFBy88KGNHKlrJrszbs2IZnoyP5sauU3ljB7JRI8Mhl8i7Oi0AKYslXkQ0eZWfKE';
  const WORKER_URL = 'https://' + 'nexi-push.nexidigital-inc' + '.workers.dev';   /* endereço do Worker nexi-push */

  const native = () =>
    window.Capacitor &&
    window.Capacitor.isNativePlatform &&
    window.Capacitor.isNativePlatform();

  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone =
    navigator.standalone === true ||
    matchMedia('(display-mode: standalone)').matches;

  let currentEmail = null;
  let currentToken = null;
  let currentPlatform = null;
  let webListening = false;

  /* Aviso na tela quando a notificação chega com o app aberto */
  function toast(title, body) {
    try {
      const t = document.createElement('div');
      t.setAttribute('role', 'status');
      t.style.cssText =
        'position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 10px);' +
        'z-index:99;background:#1a1a1a;color:#fff;border:1px solid #e8650a;border-radius:12px;' +
        'padding:10px 12px;box-shadow:0 4px 14px rgba(0,0,0,.4);font:14px system-ui,sans-serif';
      const b = document.createElement('b');
      b.textContent = title || 'Nexi Gestão';
      b.style.display = 'block';
      const m = document.createElement('span');
      m.textContent = body || '';
      t.append(b, m);
      t.onclick = () => t.remove();
      document.body.appendChild(t);
      setTimeout(() => t.remove(), 6000);
    } catch (e) {}
  }

  function save(u, token, platform) {
    if (!u || !u.email || !token) return Promise.resolve();

    currentToken = token;
    currentPlatform = platform;

    return firebase.firestore()
      .collection('push_tokens')
      .doc(token)
      .set({
        email: u.email.toLowerCase(),
        platform: platform,
        ts: Date.now()
      })
      .catch(e => {
        console.error('Erro ao registrar token push:', e);
      });
  }

  /* APK Android: plugin nativo Capacitor via ponte global */
  async function getNativePlugin() {
    if (
      window.Capacitor &&
      window.Capacitor.Plugins &&
      window.Capacitor.Plugins.PushNotifications
    ) {
      return window.Capacitor.Plugins.PushNotifications;
    }

    try {
      const mod = await import('./capacitor-push.mjs');
      if (mod && mod.PushNotifications) return mod.PushNotifications;
    } catch (e) {}

    console.error('Plugin nativo PushNotifications não encontrado.');
    return null;
  }

  async function initNative(u) {
    const P = await getNativePlugin();
    if (!P) return;

    const permission = await P.checkPermissions();
    let receive = permission.receive;

    if (receive === 'prompt' || receive === 'prompt-with-rationale') {
      const requested = await P.requestPermissions();
      receive = requested.receive;
    }

    if (receive !== 'granted') {
      console.warn('Permissão de notificações não concedida.');
      return;
    }

    /* Canal de alta prioridade: o aviso aparece na tela e toca, como mensagem */
    try {
      await P.createChannel({
        id: 'nexi',
        name: 'Nexi Gestão',
        description: 'Avisos de serviços, agenda e equipe',
        importance: 5,
        visibility: 1,
        vibration: true
      });
    } catch (e) {
      console.warn('Canal de notificação não criado:', e);
    }

    try { await P.removeAllListeners(); } catch (e) {}

    await P.addListener('pushNotificationReceived', n => {
      toast(n.title, n.body);
    });

    await P.addListener('registration', async t => {
      await save(u, t.value, 'android');
    });

    await P.addListener('registrationError', e => {
      console.error('Erro no registro de notificações:', e);
    });

    await P.register();
  }

  /* Web: Firebase Messaging + Service Worker */
  function loadLib() {
    return new Promise((resolve, reject) => {
      if (firebase.messaging) {
        resolve();
        return;
      }

      const script = document.createElement('script');
      script.src =
        'https://www.' + 'gstatic' + '.com/firebasejs/10.12.2/firebase-messaging-compat.js';

      script.onload = resolve;
      script.onerror = () =>
        reject(new Error('Não foi possível carregar Firebase Messaging.'));

      document.head.appendChild(script);
    });
  }

  async function webToken(u) {
    await loadLib();

    const reg = await navigator.serviceWorker.register(
      'firebase-messaging-sw.js'
    );

    const messaging = firebase.messaging();

    const token = await messaging.getToken({
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: reg
    });

    if (token) {
      await save(u, token, ios ? 'ios-web' : 'web');
    }

    if (!webListening) {
      webListening = true;

      messaging.onMessage(payload => {
        const n = payload.notification || {};

        toast(n.title, n.body);

        reg.showNotification(n.title || 'Nexi Gestão', {
          body: n.body || '',
          icon: 'logo.png'
        });
      });
    }
  }

  /* Botão de autorização para Web */
  function webButton(u) {
    if (
      !('Notification' in window) ||
      !('serviceWorker' in navigator)
    ) return;

    if (Notification.permission === 'granted') {
      return webToken(u);
    }

    if (Notification.permission === 'denied') {
      console.warn('Notificações bloqueadas nas configurações do navegador.');
      return;
    }

    if (document.querySelector('#nexi-push-button')) return;

    const b = document.createElement('button');
    b.id = 'nexi-push-button';
    b.type = 'button';
    b.textContent = '🔔 Notificações';
    b.className = 'sm';

    b.onclick = async () => {
      try {
        if (ios && !standalone) {
          alert(
            'No iPhone: toque em Compartilhar → Adicionar à Tela de Início, abra o app pelo ícone e tente novamente.'
          );
          return;
        }

        const result = await Notification.requestPermission();

        if (result === 'granted') {
          b.remove();
          await webToken(u);
        }
      } catch (e) {
        console.error('Erro ao ativar notificações Web:', e);
      }
    };

    const anchor = document.querySelector('#so');

    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(b, anchor);
    } else {
      document.body.appendChild(b);
    }
  }

  /* Avisa o Worker sobre uma atividade do sistema */
  window.nexiNotify = async function (a) {
    try {
      const u = firebase.auth().currentUser;

      if (!u || !WORKER_URL.startsWith('https://')) return;

      const token = await u.getIdToken();

      const response = await fetch(WORKER_URL, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'text/plain'
        },
        body: JSON.stringify({
          token: token,
          mod: a.mod,
          titulo: a.titulo,
          texto: a.texto,
          afEmail: a.afEmail || '',
          dentistEmail: a.dentistEmail || ''
        })
      });

      if (!response.ok) {
        console.error('Worker recusou a solicitação:', response.status);
      }
    } catch (e) {
      console.error('Erro ao solicitar notificação:', e);
    }
  };

  /* Ao sair, desliga este aparelho do usuário: quem sai não recebe mais os avisos dele */
  window.nexiUnlinkPush = function () {
    const token = currentToken;
    currentToken = null;
    currentEmail = null;

    if (!token || !firebase.auth().currentUser) return Promise.resolve();

    const task = firebase.firestore()
      .collection('push_tokens')
      .doc(token)
      .set({ email: '', platform: currentPlatform || '', ts: Date.now() })
      .catch(() => {});

    return Promise.race([task, new Promise(r => setTimeout(r, 3000))]);
  };

  /* Controle de login e troca de usuários */
  firebase.auth().onAuthStateChanged(async u => {
    const email = u && u.email ? u.email.toLowerCase() : null;

    if (!email) {
      currentEmail = null;
      return;
    }

    if (currentEmail === email) return;

    currentEmail = email;

    try {
      if (native()) {
        await initNative(u);
      } else {
        webButton(u);
      }
    } catch (e) {
      console.error('Erro ao inicializar notificações:', e);
    }
  });
})();
  
