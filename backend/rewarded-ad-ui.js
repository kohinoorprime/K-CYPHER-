(function () {
  "use strict";

  const REWARD_OPTIONS = [
    { type: "signal_once", title: "1 Signal Unlock", detail: "Unlock one current BUY / SELL signal." },
    { type: "duration_30m", title: "30 Minutes", detail: "Signal access for 30 minutes." },
    { type: "duration_1h", title: "1 Hour", detail: "Signal access for 1 hour." },
    { type: "duration_24h", title: "24 Hours", detail: "Signal access for 24 hours." }
  ];

  const state = {
    activeUntil: null,
    signalCreditsAvailable: 0,
    consumedSignalKeys: [],
    activeAttempt: null,
    activeRequestId: null,
    verificationTimer: null,
    verificationStarted: false,
    preRewardSnapshot: null,
    ready: false
  };

  const nativeBridge = () => window.KCypherRewardBridge || null;
  const cloud = () => window.KCypherCloud && window.KCypherCloud.client
    ? window.KCypherCloud.client
    : null;

  function canGateSignals() {
    return !!nativeBridge();
  }

  function signalKey(result, symbol, timeframe, candleTime) {
    const numericTime = Number(candleTime);
    const candleId = Number.isFinite(numericTime) && numericTime > 0
      ? String(Math.trunc(numericTime))
      : "";
    if (!candleId) return "";
    return [String(symbol).toUpperCase(), String(timeframe).toUpperCase(), result.signal, candleId].join("|");
  }

  function hasDurationAccess() {
    return !!state.activeUntil && Date.parse(state.activeUntil) > Date.now();
  }

  function hasAccess(result, symbol, timeframe, candleTime) {
    if (!canGateSignals()) return true;
    if (!result || !["BUY", "SELL"].includes(result.signal)) return true;
    return hasDurationAccess() ||
      state.consumedSignalKeys.includes(signalKey(result, symbol, timeframe, candleTime));
  }

  function ensureStyles() {
    if (document.getElementById("kc-reward-style")) return;
    const style = document.createElement("style");
    style.id = "kc-reward-style";
    style.textContent = `
      #kc-reward-modal{position:fixed;inset:0;z-index:10080;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.88)}
      #kc-reward-modal.is-open{display:flex}
      #kc-reward-modal .kc-rw-card{width:min(560px,100%);max-height:90vh;overflow:auto;background:#090909;border:1px solid #b8923a;border-radius:18px;padding:20px;color:#f4eddd;box-shadow:0 18px 55px rgba(0,0,0,.55)}
      #kc-reward-modal h2{color:#e5c06a;margin:0 0 8px;font-size:22px}
      #kc-reward-modal p{color:#c9c0ad;font-size:13px;line-height:1.5}
      #kc-reward-modal .kc-rw-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:16px 0}
      #kc-reward-modal .kc-rw-option{min-height:88px;text-align:left;background:#15130e;border:1px solid #5a4827;border-radius:12px;color:#f6e8c5;padding:12px;cursor:pointer}
      #kc-reward-modal .kc-rw-option strong{display:block;color:#e5c06a;font-size:15px;margin-bottom:6px}
      #kc-reward-modal .kc-rw-option span{font-size:12px;color:#c6bda9}
      #kc-reward-modal .kc-rw-option:disabled{opacity:.55;cursor:wait}
      #kc-reward-modal .kc-rw-status{min-height:36px;border:1px solid #3e3523;border-radius:10px;padding:10px;color:#e9d8a8;font-size:13px}
      #kc-reward-modal .kc-rw-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}
      #kc-reward-modal button.kc-rw-skip{background:transparent;border:1px solid #65552f;border-radius:10px;padding:9px 18px;color:#f0e4ca;cursor:pointer}
      #kprime-live-signal .kc-rw-locked{border:1px solid #8d6d2c;border-radius:12px;background:#11100d;padding:14px;margin:8px 0}
      #kprime-live-signal .kc-rw-locked strong{display:block;color:#e5c06a;font-size:17px;margin-bottom:6px}
      #kprime-live-signal .kc-rw-locked p{font-size:12px;color:#c6bda9;margin:6px 0}
      #kprime-live-signal .kc-rw-locked button{background:#c69a3a;color:#100e09;border:0;border-radius:9px;font-weight:800;padding:9px 13px;margin:7px 8px 0 0;cursor:pointer}
      @media(max-width:440px){#kc-reward-modal .kc-rw-options{grid-template-columns:1fr}#kc-reward-modal .kc-rw-card{padding:15px}}
    `;
    document.head.appendChild(style);
  }

  function ensureModal() {
    let modal = document.getElementById("kc-reward-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "kc-reward-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "kc-reward-title");
    modal.innerHTML = `
      <div class="kc-rw-card">
        <div style="font-size:10px;letter-spacing:.16em;color:#c69a3a;font-weight:800">KOHINOOR CYPHER · REWARDED ACCESS</div>
        <h2 id="kc-reward-title">Unlock BUY / SELL Signals</h2>
        <p>Watch an optional rewarded video to request access. The reward is added only after Google's server verification succeeds.</p>
        <div class="kc-rw-options" id="kc-reward-options"></div>
        <div class="kc-rw-status" id="kc-reward-status" role="status" aria-live="polite">Choose an unlock option. Skip is always available.</div>
        <div class="kc-rw-actions"><button class="kc-rw-skip" id="kc-reward-skip" type="button">Skip</button></div>
      </div>`;
    document.body.appendChild(modal);
    const optionsHost = modal.querySelector("#kc-reward-options");
    REWARD_OPTIONS.forEach((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "kc-rw-option";
      button.dataset.rewardType = option.type;
      const strong = document.createElement("strong");
      strong.textContent = option.title;
      const span = document.createElement("span");
      span.textContent = option.detail;
      button.append(strong, span);
      button.addEventListener("click", () => startReward(option.type));
      optionsHost.appendChild(button);
    });
    modal.querySelector("#kc-reward-skip").addEventListener("click", skipAndClose);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) skipAndClose();
    });
    return modal;
  }

  function setStatus(message) {
    const node = document.getElementById("kc-reward-status");
    if (node) node.textContent = message;
  }

  function setOptionsDisabled(disabled) {
    document.querySelectorAll("#kc-reward-options .kc-rw-option").forEach((button) => {
      button.disabled = !!disabled;
    });
  }

  function openModal() {
    const modal = ensureModal();
    modal.classList.add("is-open");
    const closeButton = modal.querySelector("#kc-reward-skip");
    closeButton.textContent = state.verificationStarted ? "Close" : "Skip";
    closeButton.focus();
    setOptionsDisabled(false);
    setStatus(state.activeUntil && Date.parse(state.activeUntil) > Date.now()
      ? "Your timed signal access is already active."
      : "Choose an unlock option. Skip is always available.");

    if (state.activeAttempt && state.activeAttempt.expiresAt &&
        Date.parse(state.activeAttempt.expiresAt) <= Date.now()) {
      state.activeAttempt = null;
      state.activeRequestId = null;
      state.preRewardSnapshot = null;
      state.verificationStarted = false;
      setOptionsDisabled(false);
      closeButton.textContent = "Skip";
      setStatus("The previous reward attempt expired without server verification. You can start again.");
      return;
    }

    if (state.activeAttempt && state.preRewardSnapshot) {
      setOptionsDisabled(true);
      refreshEntitlements().then(() => {
        if (hasNewEntitlementForAttempt()) {
          finishVerifiedAttempt();
        } else {
          closeButton.textContent = "Close";
          setStatus("A previous reward is still awaiting server verification. Checking again…");
          pollForVerifiedReward();
        }
      });
    }
  }

  async function invoke(name, body) {
    const client = cloud();
    if (!client || !client.functions) throw new Error("Please sign in to K-CYPHER first.");
    const result = await client.functions.invoke(name, { body });
    if (result.error) {
      const message = result.data && result.data.error
        ? result.data.error
        : result.error.message || "Reward service could not complete the request.";
      throw new Error(message);
    }
    return result.data || {};
  }

  async function cancelAttempt() {
    const attempt = state.activeAttempt;
    const requestId = state.activeRequestId;
    state.activeAttempt = null;
    state.activeRequestId = null;
    if (requestId && nativeBridge() && typeof nativeBridge().cancelRewardedAd === "function") {
      try { nativeBridge().cancelRewardedAd(requestId); } catch (_) {}
    }
    state.preRewardSnapshot = null;
    if (!attempt) return;
    try {
      await invoke("reward-attempt", { action: "cancel", claimNonce: attempt.claimNonce });
    } catch (_) {
      // The pending attempt expires automatically after 30 minutes.
    }
  }

  async function skipAndClose() {
    const modal = document.getElementById("kc-reward-modal");
    if (modal) modal.classList.remove("is-open");
    if (state.activeAttempt && !state.verificationStarted) await cancelAttempt();
  }

  function hasNewEntitlementForAttempt() {
    const attempt = state.activeAttempt;
    const before = state.preRewardSnapshot;
    if (!attempt || !before) return false;
    if (attempt.rewardType === "signal_once") {
      return state.signalCreditsAvailable > before.signalCreditsAvailable;
    }
    const currentUntil = state.activeUntil ? Date.parse(state.activeUntil) : 0;
    const previousUntil = before.activeUntil ? Date.parse(before.activeUntil) : 0;
    return currentUntil > previousUntil;
  }

  function finishVerifiedAttempt() {
    setStatus("Reward verified by Google and recorded on the K-CYPHER server.");
    setOptionsDisabled(false);
    state.activeAttempt = null;
    state.activeRequestId = null;
    state.verificationStarted = false;
    state.preRewardSnapshot = null;
    if (state.verificationTimer) clearTimeout(state.verificationTimer);
    state.verificationTimer = null;
    const closeButton = document.getElementById("kc-reward-skip");
    if (closeButton) closeButton.textContent = "Skip";
  }

  async function startReward(rewardType) {
    if (state.activeAttempt) {
      const pendingExpiry = Date.parse(state.activeAttempt.expiresAt || "");
      if (!Number.isFinite(pendingExpiry) || pendingExpiry > Date.now()) {
        setStatus("A previous reward attempt is still pending. Check its server verification or close this panel.");
        return;
      }
      state.activeAttempt = null;
      state.activeRequestId = null;
      state.preRewardSnapshot = null;
      state.verificationStarted = false;
    }
    const bridge = nativeBridge();
    if (!bridge || typeof bridge.showRewardedAd !== "function" ||
        typeof bridge.isRewardedAdAvailable !== "function" ||
        !bridge.isRewardedAdAvailable()) {
      setStatus("Rewarded ads are unavailable. Check the app consent setting or use Skip.");
      return;
    }

    setOptionsDisabled(true);
    setStatus("Checking existing reward access…");
    try {
      await refreshEntitlements();
      state.preRewardSnapshot = {
        activeUntil: state.activeUntil,
        signalCreditsAvailable: state.signalCreditsAvailable
      };
      setStatus("Creating a secure, one-time reward attempt…");
      const attempt = await invoke("reward-attempt", { action: "create", rewardType });
      if (!attempt.claimNonce || !attempt.userId || !attempt.rewardedAdUnitId || !attempt.customData) {
        throw new Error("The reward server returned an incomplete attempt.");
      }
      const requestId = crypto.randomUUID();
      state.activeAttempt = attempt;
      state.activeRequestId = requestId;
      state.verificationStarted = false;
      const closeButton = document.getElementById("kc-reward-skip");
      if (closeButton) closeButton.textContent = "Skip";
      setStatus("Loading a Google test rewarded ad…");

      bridge.showRewardedAd(
        attempt.rewardedAdUnitId,
        attempt.userId,
        attempt.customData,
        requestId
      );
    } catch (error) {
      setOptionsDisabled(false);
      setStatus(error && error.message ? error.message : "Unable to start the reward.");
      if (state.activeAttempt) await cancelAttempt();
      state.preRewardSnapshot = null;
    }
  }

  async function refreshEntitlements() {
    try {
      const data = await invoke("reward-entitlement", { action: "status" });
      state.activeUntil = data.activeUntil || null;
      state.signalCreditsAvailable = Number.isSafeInteger(data.signalCreditsAvailable)
        ? data.signalCreditsAvailable
        : 0;
      state.consumedSignalKeys = Array.isArray(data.consumedSignalKeys)
        ? data.consumedSignalKeys.filter((key) => typeof key === "string")
        : [];
    } catch (_) {
      // Keep the signal locked if entitlement status cannot be confirmed.
      state.activeUntil = null;
      state.signalCreditsAvailable = 0;
      state.consumedSignalKeys = [];
    }
    state.ready = true;
    if (typeof window.__kcPrimeLiveRefresh === "function") window.__kcPrimeLiveRefresh();
  }

  async function pollForVerifiedReward() {
    if (state.verificationTimer) clearTimeout(state.verificationTimer);
    const start = Date.now();
    const maxWait = 90_000;

    const poll = async () => {
      await refreshEntitlements();
      const verified = hasDurationAccess() || state.signalCreditsAvailable > 0;
      if (verified && hasNewEntitlementForAttempt()) {
        finishVerifiedAttempt();
        return;
      }
      if (Date.now() - start >= maxWait) {
        setStatus("Server verification is still pending. No unlock has been granted yet; close this panel and check again later.");
        setOptionsDisabled(true);
        state.activeRequestId = null;
        const closeButton = document.getElementById("kc-reward-skip");
        if (closeButton) closeButton.textContent = "Close";
        // Keep verificationStarted true so closing the panel never cancels an
        // ad that completed while Google's signed SSV callback is still pending.
        return;
      }
      state.verificationTimer = setTimeout(poll, 3_000);
    };
    await poll();
  }

  async function consumeSingleSignal(result, symbol, timeframe, candleTime) {
    if (state.signalCreditsAvailable < 1) return false;
    const key = signalKey(result, symbol, timeframe, candleTime);
    if (!key) {
      setStatus("The latest candle timestamp is unavailable. Refresh the market data before using this signal unlock.");
      return false;
    }
    try {
      setStatus("Confirming your one-signal credit…");
      const data = await invoke("reward-entitlement", {
        action: "consume_signal",
        signalKey: key
      });
      if (!data.consumed || data.signalKey !== key) {
        await refreshEntitlements();
        return false;
      }
      await refreshEntitlements();
      if (typeof window.__kcPrimeLiveRefresh === "function") window.__kcPrimeLiveRefresh();
      return true;
    } catch (error) {
      setStatus(error && error.message ? error.message : "The signal credit could not be used.");
      return false;
    }
  }

  function renderLocked(host, result, symbol, timeframe, candleTime) {
    host.innerHTML = `
      <div class="kc-rw-locked">
        <strong>${result.signal} SIGNAL LOCKED</strong>
        <p>Use a verified reward to reveal this current K-PRIME signal. Market data remains visible.</p>
        <div class="kc-rw-action-host"></div>
        <p class="kc-rw-detail">A client ad callback alone does not unlock access; server verification is required.</p>
      </div>`;
    const actions = host.querySelector(".kc-rw-action-host");
    if (state.signalCreditsAvailable > 0) {
      const use = document.createElement("button");
      use.type = "button";
      use.textContent = "Use 1 Signal Unlock";
      use.disabled = !signalKey(result, symbol, timeframe, candleTime);
      use.addEventListener("click", () => consumeSingleSignal(result, symbol, timeframe, candleTime));
      actions.appendChild(use);
    }
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "Unlock Options";
    open.addEventListener("click", openModal);
    actions.appendChild(open);
  }

  window.addEventListener("kcypher:reward-ad-status", (event) => {
    const detail = event && event.detail ? event.detail : {};
    if (!state.activeRequestId || detail.requestId !== state.activeRequestId) return;

    if (detail.status === "loading") {
      setStatus("Loading the rewarded video…");
    } else if (detail.status === "shown") {
      setStatus("Watch the video to request the selected unlock. The server will verify it.");
    } else if (detail.status === "client_earned") {
      state.verificationStarted = true;
      const closeButton = document.getElementById("kc-reward-skip");
      if (closeButton) closeButton.textContent = "Close";
      setStatus("Video completed. Waiting for Google's signed server verification…");
      pollForVerifiedReward();
    } else if (detail.status === "earned_closed" && state.activeAttempt) {
      state.verificationStarted = true;
      const closeButton = document.getElementById("kc-reward-skip");
      if (closeButton) closeButton.textContent = "Close";
      if (!state.verificationTimer) pollForVerifiedReward();
    } else if (detail.status === "closed") {
      cancelAttempt().then(() => {
        setOptionsDisabled(false);
        setStatus("Video closed before completion. No reward was granted.");
      });
    } else if (["failed", "not_ready", "not_allowed", "invalid_request", "busy"].includes(detail.status)) {
      cancelAttempt().then(() => {
        setOptionsDisabled(false);
        setStatus(detail.status === "failed"
          ? "The ad could not be loaded. No reward was granted."
          : "Rewarded ad is not available right now. No reward was granted.");
      });
    }
  });

  function mount() {
    ensureStyles();
    ensureModal();
    if (!canGateSignals()) return;

    // Re-render the current live card after the WebView exposes the native bridge.
    if (typeof window.__kcPrimeLiveRefresh === "function") window.__kcPrimeLiveRefresh();
    if (window.KCypherCloud && typeof window.KCypherCloud.onAuthStateChange === "function") {
      try {
        window.KCypherCloud.onAuthStateChange((_event, session) => {
          // Defer the authenticated function call until Supabase releases its auth lock.
          window.setTimeout(() => {
            if (session && session.user) {
              refreshEntitlements();
            } else {
              state.activeUntil = null;
              state.signalCreditsAvailable = 0;
              state.consumedSignalKeys = [];
              if (typeof window.__kcPrimeLiveRefresh === "function") window.__kcPrimeLiveRefresh();
            }
          }, 0);
        });
      } catch (_) {}
    }
    refreshEntitlements();
  }

  window.KCypherRewardUnlock = Object.freeze({
    shouldGate: canGateSignals,
    hasDurationAccess,
    hasAccess,
    renderLocked,
    open: openModal,
    refresh: refreshEntitlements
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
})();
