/* K-CYPHER Supabase integration bridge.
 * Connects the existing account panel and local practice/watchlist data
 * to the shared Supabase account without changing the trading UI.
 */
(function () {
  "use strict";
  const cloud = window.KCypherCloud;
  if (!cloud) {
    console.error("K-CYPHER: Supabase client helper was not loaded.");
    return;
  }

  const root = document.getElementById("kcx");
  if (!root) return;

  let tab = "in";
  let busy = false;
  let message = "";
  let messageKind = "info";
  let activeUserId = null;
  let syncPaused = false;
  let syncTimer = null;
  let syncQueue = Promise.resolve();
  let userDataChannel = null;
  let lastCloudUpdatedAt = null;

  const $ = (id) => document.getElementById(id);

  function notifyAndroid(method) {
    // On initial app launch, wait until the logo-only intro has finished.
    // Authentication restoration can complete before the animation does.
    const splash = document.getElementById("kc-launch-splash");
    if (splash && !splash.classList.contains("kc-leaving")) {
      window.addEventListener("kcypher:splash-dismissed", () => notifyAndroid(method), { once: true });
      return;
    }
    const bridge = window.KCypherNavigationBridge;
    if (!bridge || typeof bridge[method] !== "function") return;
    try {
      bridge[method]();
    } catch (error) {
      console.warn("K-CYPHER Android navigation bridge:", error);
    }
  }
  const read = (key, fallback) => {
    try {
      const value = localStorage.getItem(key);
      return value == null ? fallback : JSON.parse(value);
    } catch (_) {
      return fallback;
    }
  };
  const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const escapeHTML = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
  const userName = (user) => {
    const meta = user && user.user_metadata ? user.user_metadata : {};
    return String(meta.full_name || meta.name || (user && user.email ? user.email.split("@")[0] : "K-CYPHER User")).slice(0, 40);
  };

  function setStatus(text, kind) {
    message = text || "";
    messageKind = kind || "info";
    const el = $("kc-cloud-msg");
    if (el) {
      el.textContent = message;
      el.style.color = messageKind === "error" ? "#B42318" : messageKind === "success" ? "#067647" : "#475569";
    }
  }

  function currentAccount() {
    const id = read("kc_sess", null);
    const accounts = read("kc_accts", []);
    return Array.isArray(accounts) ? accounts.find((item) => item && item.id === id) || null : null;
  }

  function activateLocalAccount(user) {
    if (!user || !user.id) return;
    if (activeUserId === user.id && currentAccount()) return;
    // Stop the previous account's Realtime channel before switching identities.
    if (activeUserId && activeUserId !== user.id) stopUserDataRealtime();
    syncPaused = true;
    const oldSession = read("kc_sess", null);
    if (oldSession !== user.id && !localStorage.getItem("kc_previous_local_session")) {
      write("kc_previous_local_session", oldSession);
    }
    const accounts = read("kc_accts", []);
    const safeAccounts = Array.isArray(accounts) ? accounts.filter((item) => item && item.id !== user.id) : [];
    safeAccounts.push({
      id: user.id,
      name: userName(user),
      contact: user.email || "",
      cloud: true
    });
    write("kc_accts", safeAccounts);
    write("kc_sess", user.id);
    activeUserId = user.id;
    syncPaused = false;
    const label = document.querySelector('.mnp [data-kc="acc"] .kt');
    if (label) label.textContent = "Account · " + userName(user);
  }

  function clearLocalCloudAccount() {
    if (!activeUserId) return;
    stopUserDataRealtime();
    syncPaused = true;
    const accounts = read("kc_accts", []);
    write("kc_accts", (Array.isArray(accounts) ? accounts : []).filter((item) => item && item.id !== activeUserId));
    const previous = read("kc_previous_local_session", null);
    write("kc_sess", previous);
    localStorage.removeItem("kc_previous_local_session");
    activeUserId = null;
    syncPaused = false;
    const label = document.querySelector('.mnp [data-kc="acc"] .kt');
    if (label) label.textContent = "Account / Sign up";
  }

  function newPractice() {
    return { bal: 10000, start: 10000, pos: [], hist: [] };
  }

  function stopUserDataRealtime() {
    if (userDataChannel) {
      cloud.client.removeChannel(userDataChannel).catch(() => {});
      userDataChannel = null;
    }
    lastCloudUpdatedAt = null;
  }

  function applyRemoteUserData(row) {
    if (!row || row.user_id !== activeUserId || !row.updated_at) return;
    if (lastCloudUpdatedAt && Date.parse(row.updated_at) <= Date.parse(lastCloudUpdatedAt)) return;
    syncPaused = true;
    try {
      write("kc_" + row.user_id + "_prac", row.prac && typeof row.prac === "object" ? row.prac : newPractice());
      write("kc_" + row.user_id + "_jr", Array.isArray(row.journal) ? row.journal : []);
      write("kp_wl", Array.isArray(row.watchlist) ? row.watchlist : []);
      write("kp_al", Array.isArray(row.alerts) ? row.alerts : []);
      if (row.settings && Array.isArray(row.settings.cardOrder)) write("kc_order", row.settings.cardOrder);
      lastCloudUpdatedAt = row.updated_at;
    } finally {
      syncPaused = false;
    }
    document.dispatchEvent(new Event("kcypher:cloud-remote-update"));
    setStatus("Live cloud update received on this device.", "success");
  }

  function startUserDataRealtime(userId) {
    if (!userId || userId !== activeUserId) return;
    if (userDataChannel) cloud.client.removeChannel(userDataChannel).catch(() => {});
    userDataChannel = cloud.client
      .channel("kcypher-user-data:" + userId)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "user_data",
        filter: "user_id=eq." + userId
      }, (payload) => applyRemoteUserData(payload.new))
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setStatus("Live cloud updates disconnected. Your next sync will retry.", "error");
        }
      });
  }

  async function activateCloudUser(user) {
    if (!user || !user.id) return;
    if (activeUserId === user.id && currentAccount()) return;
    activateLocalAccount(user);
    syncPaused = true;
    try {
      const remote = await cloud.loadCloudData();
      if (!remote.updated_at) {
        const guestPractice = read("kc_guest_prac", null);
        const guestJournal = read("kc_guest_jr", null);
        const watchlist = read("kp_wl", []);
        const alerts = read("kp_al", []);
        const cardOrder = read("kc_order", []);
        await cloud.saveCloudData({
          prac: guestPractice && typeof guestPractice === "object" ? guestPractice : newPractice(),
          journal: Array.isArray(guestJournal) ? guestJournal : [],
          profile: { name: userName(user), email: user.email || "" },
          watchlist: Array.isArray(watchlist) ? watchlist.slice(0, 50) : [],
          alerts: Array.isArray(alerts) ? alerts.slice(0, 100) : [],
          settings: { cardOrder: Array.isArray(cardOrder) ? cardOrder : [] }
        });
      }
      const latest = await cloud.loadCloudData();
      lastCloudUpdatedAt = latest.updated_at || null;
      const practice = latest.prac && typeof latest.prac === "object" && Object.keys(latest.prac).length
        ? latest.prac : newPractice();
      write("kc_" + user.id + "_prac", practice);
      write("kc_" + user.id + "_jr", Array.isArray(latest.journal) ? latest.journal : []);
      write("kp_wl", Array.isArray(latest.watchlist) ? latest.watchlist : []);
      write("kp_al", Array.isArray(latest.alerts) ? latest.alerts : []);
      if (latest.settings && Array.isArray(latest.settings.cardOrder)) write("kc_order", latest.settings.cardOrder);
      syncPaused = false;
      startUserDataRealtime(user.id);
      setStatus("Signed in. Your K-CYPHER data is synced and live updates are connected.", "success");
    } catch (error) {
      syncPaused = false;
      setStatus(error && error.message ? error.message : "Signed in, but cloud sync could not finish.", "error");
    }
    renderAccount();
    document.dispatchEvent(new Event("kcypher:cloud-ready"));
    notifyAndroid("showNativeHome");
  }

  function queueSync(key) {
    if (syncPaused || !activeUserId || !key) return;
    const id = activeUserId;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const patch = {};
      if (key === "kc_" + id + "_prac") {
        const value = read(key, newPractice());
        if (value && typeof value === "object" && !Array.isArray(value)) patch.prac = value;
      } else if (key === "kc_" + id + "_jr") {
        const value = read(key, []);
        if (Array.isArray(value)) patch.journal = value.slice(0, 500);
      } else if (key === "kp_wl") {
        const value = read(key, []);
        if (Array.isArray(value)) patch.watchlist = value.slice(0, 50);
      } else if (key === "kp_al") {
        const value = read(key, []);
        if (Array.isArray(value)) patch.alerts = value.slice(0, 100);
      } else if (key === "kc_order") {
        const value = read(key, []);
        if (Array.isArray(value)) patch.settings = { cardOrder: value.slice(0, 100) };
      }
      if (!Object.keys(patch).length) return;
      syncQueue = syncQueue.then(() => {
        if (activeUserId !== id) return;
        return cloud.saveCloudData(patch);
      }).catch((error) => {
        console.warn("K-CYPHER cloud sync:", error);
        setStatus("Cloud sync issue: " + (error.message || "please try again"), "error");
      });
    }, 900);
  }

  const originalSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    originalSetItem.call(this, key, value);
    if (this === localStorage) queueSync(String(key));
  };

  function renderAccount() {
    const body = $("kcb");
    if (!body) return;
    const account = currentAccount();
    if (account && account.cloud) {
      body.innerHTML =
        '<div class="kc-k"><div class="kc-h">SUPABASE ACCOUNT</div>' +
        '<div style="font-size:20px;font-weight:800">' + escapeHTML(account.name) + '</div>' +
        '<div class="kc-m" style="margin-top:4px">' + escapeHTML(account.contact) + '</div>' +
        '<div class="kc-note" style="margin-top:10px">Your account is connected. Watchlist, alerts, practice and journal data sync when you are online.</div>' +
        '<div id="kc-cloud-msg" class="kc-msg" role="status" aria-live="polite"></div>' +
        '<button class="kc-b kc-w kc-o" data-k="cloud-sync">Sync now</button>' +
        '<button class="kc-b kc-w" style="margin-top:10px" data-k="out">Sign out</button></div>';
      setStatus(message || "Supabase account connected.", messageKind);
      return;
    }
    body.innerHTML =
      '<div class="kc-k"><div class="kc-h">K-CYPHER CLOUD ACCOUNT</div>' +
      '<div class="kc-tabs"><button class="kc-b' + (tab === "up" ? "" : " kc-o") + '" data-k="tab" data-id="up">Create account</button>' +
      '<button class="kc-b' + (tab === "in" ? "" : " kc-o") + '" data-k="tab" data-id="in">Sign in</button></div>' +
      (tab === "up" ? '<label for="kc-auth-name">Name</label><input id="kc-auth-name" maxlength="40" autocomplete="name" placeholder="Your name">' : '') +
      '<label for="kc-auth-email">Email address</label><input id="kc-auth-email" type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="name@example.com">' +
      '<label for="kc-auth-password">Password</label><input id="kc-auth-password" type="password" autocomplete="' + (tab === "up" ? "new-password" : "current-password") + '" minlength="8" maxlength="72" placeholder="At least 8 characters">' +
      '<div id="kc-cloud-msg" class="kc-msg" role="status" aria-live="polite"></div>' +
      '<button class="kc-b kc-w" data-k="' + (tab === "up" ? "up" : "in") + '">' + (tab === "up" ? "Create account" : "Sign in") + '</button></div>' +
      '<div class="kc-note">Email confirmation may be required. Use a password you do not use on other sites. Your data is private to your signed-in account.</div>';
    setStatus(message, messageKind);
  }

  async function submitAuth(action) {
    if (busy) return;
    const email = ($("kc-auth-email") && $("kc-auth-email").value || "").trim();
    const password = $("kc-auth-password") && $("kc-auth-password").value || "";
    const name = $("kc-auth-name") && $("kc-auth-name").value.trim() || "";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setStatus("Enter a valid email address.", "error");
    if (password.length < 8) return setStatus("Password must contain at least 8 characters.", "error");
    if (action === "up" && !name) return setStatus("Enter your name.", "error");
    busy = true;
    setStatus(action === "up" ? "Creating your account…" : "Signing in…", "info");
    const button = root.querySelector('[data-k="' + action + '"]');
    if (button) button.disabled = true;
    try {
      if (action === "up") {
        const result = await cloud.signUp(email, password, { full_name: name });
        if (result.error) throw result.error;
        if (result.data && result.data.session && result.data.user) {
          await activateCloudUser(result.data.user);
        } else {
          setStatus("Account created. Check your email to confirm it, then return here and sign in.", "success");
          tab = "in";
          renderAccount();
          setStatus("Account created. Confirm your email, then sign in.", "success");
        }
      } else {
        const result = await cloud.signIn(email, password);
        if (result.error) throw result.error;
        await activateCloudUser(result.data.user);
      }
    } catch (error) {
      setStatus(error && error.message ? error.message : "Authentication failed. Please try again.", "error");
    } finally {
      busy = false;
      const b = root.querySelector('[data-k="' + action + '"]');
      if (b) b.disabled = false;
    }
  }

  async function signOut() {
    if (busy) return;
    busy = true;
    try {
      const result = await cloud.signOut();
      if (result.error) throw result.error;
      clearLocalCloudAccount();
      document.dispatchEvent(new Event("kcypher:signed-out"));
      notifyAndroid("showSignIn");
      message = "You are signed out.";
      messageKind = "success";
      renderAccount();
    } catch (error) {
      setStatus(error && error.message ? error.message : "Could not sign out.", "error");
    } finally {
      busy = false;
    }
  }

  async function manualSync() {
    if (!activeUserId) return;
    setStatus("Syncing your K-CYPHER data…", "info");
    try {
      const id = activeUserId;
      const patch = {
        prac: read("kc_" + id + "_prac", newPractice()),
        journal: read("kc_" + id + "_jr", []),
        watchlist: read("kp_wl", []),
        alerts: read("kp_al", []),
        settings: { cardOrder: read("kc_order", []) }
      };
      await cloud.saveCloudData(patch);
      setStatus("Sync completed.", "success");
    } catch (error) {
      setStatus(error && error.message ? error.message : "Sync failed.", "error");
    }
  }

  document.addEventListener("click", function (event) {
    const accountButton = event.target.closest('[data-kc="acc"]');
    if (accountButton) {
      setTimeout(renderAccount, 0);
      return;
    }
    const actionButton = event.target.closest('#kcx [data-k]');
    if (!actionButton) return;
    const action = actionButton.dataset.k;
    if (!["up", "in", "out", "del", "tab", "cloud-sync"].includes(action)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (action === "tab") {
      tab = actionButton.dataset.id === "up" ? "up" : "in";
      message = "";
      renderAccount();
    } else if (action === "up" || action === "in") {
      submitAuth(action);
    } else if (action === "out") {
      signOut();
    } else if (action === "cloud-sync") {
      manualSync();
    }
  }, true);

  cloud.onAuthStateChange(function (event, session) {
    if (session && session.user) {
      setTimeout(() => activateCloudUser(session.user), 0);
    } else if (event === "SIGNED_OUT" && activeUserId) {
      clearLocalCloudAccount();
      document.dispatchEvent(new Event("kcypher:signed-out"));
      notifyAndroid("showSignIn");
      if (root.classList.contains("open")) renderAccount();
    }
  });

  cloud.currentUser().then((user) => {
    if (user) activateCloudUser(user);
  }).catch((error) => console.warn("K-CYPHER session restore:", error));
})();