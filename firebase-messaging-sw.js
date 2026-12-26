/* K-CYPHER Firebase Cloud Messaging service worker.
 * Firebase client config only; no server credentials belong here.
 */
importScripts("https://www.gstatic.com/firebasejs/13.5.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyCPO8avNGMyCv3nl6dIRaToCIyWetJWP-A",
  authDomain: "k-cypherprimex.firebaseapp.com",
  projectId: "k-cypherprimex",
  storageBucket: "k-cypherprimex.firebasestorage.app",
  messagingSenderId: "434436034675",
  appId: "1:434436034675:web:ed126c589b9dd160e55a06",
  measurementId: "G-K5E589DHZY"
});

const messaging = firebase.messaging();

// Notification payloads are displayed automatically by FCM in the background.
// This handler covers data-only messages without creating duplicate notifications.
messaging.onBackgroundMessage((payload) => {
  if (payload && payload.notification) return;
  const data = payload && payload.data ? payload.data : {};
  const title = data.title || "K-CYPHER";
  const options = {
    body: data.body || "You have a new K-CYPHER update.",
    data: { url: data.url || "./" }
  };
  return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requested = event.notification && event.notification.data && event.notification.data.url;
  let target;
  try {
    target = new URL(requested || "./", self.location.origin);
    if (target.origin !== self.location.origin) target = new URL("./", self.location.origin);
  } catch (_) {
    target = new URL("./", self.location.origin);
  }
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin)) {
        return client.navigate(target.href).then((page) => (page || client).focus());
      }
    }
    return self.clients.openWindow(target.href);
  }));
});
