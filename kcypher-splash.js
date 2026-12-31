(() => {
  "use strict";

  if (document.getElementById("kc-launch-splash")) return;

  const style = document.createElement("style");
  style.id = "kc-launch-splash-style";
  style.textContent = `
    #kc-launch-splash {
      position: fixed;
      inset: 0;
      z-index: 2147483000;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 18px;
      padding: 24px;
      background: #030303;
      opacity: 1;
      transition: opacity .35s ease;
    }
    #kc-launch-splash.kc-leaving {
      opacity: 0;
      pointer-events: none;
    }
    #kc-launch-splash video {
      display: block;
      width: min(100%, 900px);
      max-height: 76dvh;
      object-fit: contain;
      background: #030303;
      border: 0;
      outline: 0;
      pointer-events: none;
      user-select: none;
      -webkit-user-drag: none;
    }
    #kc-launch-splash.kc-video-error video {
      display: none;
    }
    #kc-launch-splash .kc-fallback {
      display: none;
      width: min(86vw, 620px);
      max-height: 72dvh;
      object-fit: contain;
      pointer-events: none;
      user-select: none;
      -webkit-user-drag: none;
      filter: drop-shadow(0 0 24px #d4b45a22);
      animation: kc-logo-reveal 1.8s ease both;
    }
    #kc-launch-splash.kc-video-error .kc-fallback {
      display: block;
    }
    #kc-launch-splash .kc-login {
      min-width: 210px;
      min-height: 52px;
      border: 1px solid #d8b45b;
      border-radius: 999px;
      background: linear-gradient(135deg, #f0d58a, #a77b24);
      color: #171208;
      font: 800 15px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
      letter-spacing: .12em;
      box-shadow: 0 8px 28px #c69b3d2b;
      cursor: pointer;
      opacity: 0;
      visibility: hidden;
      transform: translateY(10px);
      transition: opacity .35s ease, transform .35s ease, visibility .35s ease;
    }
    #kc-launch-splash .kc-login.kc-ready {
      opacity: 1;
      visibility: visible;
      transform: translateY(0);
    }
    @keyframes kc-logo-reveal {
      0% { opacity: 0; transform: scale(.92); filter: brightness(1.8); }
      60% { opacity: 1; transform: scale(1.02); }
      100% { opacity: 1; transform: scale(1); filter: brightness(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      #kc-launch-splash,
      #kc-launch-splash .kc-login {
        transition: none;
      }
      #kc-launch-splash .kc-fallback {
        animation: none;
      }
    }
  `;
  document.head.appendChild(style);

  const splash = document.createElement("section");
  splash.id = "kc-launch-splash";
  splash.setAttribute("role", "dialog");
  splash.setAttribute("aria-label", "K-CYPHER logo animation");
  splash.innerHTML = '<video id="kc-launch-video" autoplay muted playsinline preload="auto" disablepictureinpicture disableremoteplayback controlslist="nodownload noplaybackrate noremoteplayback" aria-label="K-CYPHER logo animation"><source src="./kcypher-intro.mp4" type="video/mp4"></video><img class="kc-fallback" src="./kcypher-logo.webp" alt="KOHINOOR CYPHER logo"><button class="kc-login" id="kc-launch-login" type="button">LOGIN / SIGN IN</button>';
  document.body.appendChild(splash);

  const video = splash.querySelector("#kc-launch-video");
  const login = splash.querySelector("#kc-launch-login");
  let animationFinished = false;
  let sessionResolved = false;
  let isAuthenticated = false;
  let closed = false;

  function closeSplash() {
    if (closed) return;
    closed = true;
    splash.classList.add("kc-leaving");
    window.setTimeout(() => {
      splash.remove();
      window.dispatchEvent(new Event("kcypher:splash-dismissed"));
      if (isAuthenticated && window.KCypherNavigationBridge &&
          typeof window.KCypherNavigationBridge.showNativeHome === "function") {
        try {
          window.KCypherNavigationBridge.showNativeHome();
        } catch (error) {
          console.warn("K-CYPHER Android launch:", error);
        }
      }
    }, 360);
  }

  function settleSession(authenticated) {
    // A slow cloud restore may finish after the fallback timer displayed Login.
    // A confirmed cloud session must be allowed to upgrade that temporary state.
    if (sessionResolved) {
      if (authenticated && !isAuthenticated) {
        isAuthenticated = true;
        revealNextStep();
      }
      return;
    }
    sessionResolved = true;
    isAuthenticated = authenticated;
    revealNextStep();
  }

  function revealNextStep() {
    if (!animationFinished || !sessionResolved || closed) return;
    if (isAuthenticated) {
      closeSplash();
      return;
    }
    login.classList.add("kc-ready");
    login.focus({ preventScroll: true });
  }

  function finishAnimation() {
    if (animationFinished) return;
    animationFinished = true;
    revealNextStep();
  }

  // Supabase persists the session in the browser. A stored session means
  // this user has already signed in; do not ask them to log in on every launch.
  const sessionCheck = window.KCypherCloud &&
    window.KCypherCloud.client &&
    window.KCypherCloud.client.auth &&
    typeof window.KCypherCloud.client.auth.getSession === "function"
      ? window.KCypherCloud.client.auth.getSession()
      : Promise.resolve({ data: { session: null } });

  Promise.resolve(sessionCheck)
    .then(result => settleSession(Boolean(
      result &&
      !result.error &&
      result.data &&
      result.data.session &&
      result.data.session.user &&
      result.data.session.user.id
    )))
    .catch(() => settleSession(false));

  // The auth bridge emits this only after it has restored and activated a
  // real Supabase user. It also covers slow session restoration beyond 4s.
  document.addEventListener("kcypher:cloud-ready", () => settleSession(true), { once: true });

  // A network/storage fault must not leave the launch screen stuck forever.
  window.setTimeout(() => settleSession(false), 4000);

  video.addEventListener("ended", finishAnimation, { once: true });
  video.addEventListener("error", () => {
    splash.classList.add("kc-video-error");
    window.setTimeout(finishAnimation, 1900);
  }, { once: true });

  video.controls = false;
  video.disablePictureInPicture = true;
  video.disableRemotePlayback = true;
  const playPromise = video.play();
  if (playPromise && typeof playPromise.catch === "function") {
    playPromise.catch(() => {
      splash.classList.add("kc-video-error");
      window.setTimeout(finishAnimation, 1900);
    });
  }
  window.setTimeout(finishAnimation, 9000);

  login.addEventListener("click", () => {
    closeSplash();
    window.setTimeout(() => {
      const account = document.querySelector('[data-kc="acc"]');
      if (account) account.click();
    }, 360);
  });
})();
