/* K-CYPHER Firebase Web Push client.
 * Requires an authenticated Supabase session and an explicit user click.
 * Device-token sync to Supabase is intentionally pending DB approval.
 */
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getMessaging, getToken, isSupported, onMessage } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging.js";

const firebaseConfig = {
  apiKey: "AIzaSyCPO8avNGMyCv3nl6dIRaToCIyWetJWP-A",
  authDomain: "k-cypherprimex.firebaseapp.com",
  projectId: "k-cypherprimex",
  storageBucket: "k-cypherprimex.firebasestorage.app",
  messagingSenderId: "434436034675",
  appId: "1:434436034675:web:ed126c589b9dd160e55a06",
  measurementId: "G-K5E589DHZY"
};
const vapidKey = "BII20TnuO22U-qR9xfoNE6sVF_nZ3tYnTOBsywq6BACVWCXfcJhwPwwXR8Yuu8I4ApBq_6_-6l2VFc9M_S-HaRI";
const cloud = window.KCypherCloud;

let messagingPromise;

async function getMessagingClient() {
  if (!messagingPromise) {
    messagingPromise = (async () => {
      if (!(await isSupported())) throw new Error("This browser does not support Firebase Web Push.");
      const app = getApps().find((item) => item.name === "[DEFAULT]") || initializeApp(firebaseConfig);
      const messaging = getMessaging(app);
      onMessage(messaging, (payload) => {
        window.dispatchEvent(new CustomEvent("kcypher:push-message", { detail: payload }));
      });
      return messaging;
    })();
  }
  return messagingPromise;
}

async function enablePush() {
  if (!cloud || !cloud.client) throw new Error("K-CYPHER account services are not ready. Reload and try again.");
  if (!("serviceWorker" in navigator) || !("Notification" in window)) {
    throw new Error("This browser does not support web notifications.");
  }
  const { data, error } = await cloud.client.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Please sign in to your K-CYPHER account first.");

  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notification permission was not granted.");

  const swUrl = new URL("../firebase-messaging-sw.js", import.meta.url);
  const scope = new URL("../", import.meta.url).pathname;
  const registration = await navigator.serviceWorker.register(swUrl.href, { scope });
  const messaging = await getMessagingClient();
  const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error("Firebase did not return a Web Push token.");

  localStorage.setItem("kc_fcm_web_token", token);
  localStorage.setItem("kc_fcm_web_enabled_at", new Date().toISOString());
  window.dispatchEvent(new CustomEvent("kcypher:push-enabled", { detail: { platform: "web" } }));
  return "Push is enabled on this browser. Secure account/device sync is the next step.";
}

window.KCypherPush = Object.freeze({ enable: enablePush });

function mountPushControl() {
  const menu = document.getElementById("mnp");
  const account = menu && menu.querySelector('[data-kc="acc"]');
  if (!menu || !account || menu.querySelector("#kc-push-enable")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.id = "kc-push-enable";
  button.className = account.className || "mi";
  button.innerHTML = '<span class="kt">Enable Push Notifications</span>';
  button.addEventListener("click", async () => {
    button.disabled = true;
    const label = button.querySelector(".kt") || button;
    const original = label.textContent;
    label.textContent = "Enabling notifications…";
    try {
      label.textContent = await enablePush();
    } catch (error) {
      label.textContent = error && error.message ? error.message : "Could not enable notifications.";
    } finally {
      window.setTimeout(() => {
        label.textContent = original;
        button.disabled = false;
      }, 6500);
    }
  });
  account.insertAdjacentElement("afterend", button);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountPushControl, { once: true });
} else {
  mountPushControl();
}
