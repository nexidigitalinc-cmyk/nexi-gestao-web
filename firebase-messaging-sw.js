/* Service Worker de notificações (web / PWA). Fica na mesma pasta do index.html */
importScripts(
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js',
  'config.js'            /* define FIREBASE_CONFIG */
);
firebase.initializeApp(FIREBASE_CONFIG);
/* Com payload "notification", o FCM exibe sozinho em segundo plano e abre o link ao tocar. */
firebase.messaging();
