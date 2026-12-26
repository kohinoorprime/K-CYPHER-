/* K-CYPHER Supabase client — browser-safe publishable key only.
 * Load @supabase/supabase-js UMD before this file.
 * User rows are protected by public.user_data RLS policies.
 */
(function (global) {
  "use strict";

  const SUPABASE_URL = "https://ojiuppelwaaqtrdhryly.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_8FDmJC27lUVYkjuHbtyDvA_mQAmZ1t3";

  if (!global.supabase || typeof global.supabase.createClient !== "function") {
    throw new Error("K-CYPHER: load the pinned Supabase JS SDK before supabase-client.js");
  }

  const client = global.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });

  const DATA_FIELDS = ["prac", "journal", "profile", "watchlist", "alerts", "settings"];
  const DEFAULTS = {
    prac: {},
    journal: [],
    profile: {},
    watchlist: [],
    alerts: [],
    settings: {}
  };

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function validatePatch(patch) {
    if (!isPlainObject(patch)) throw new TypeError("Cloud data must be an object");
    for (const key of Object.keys(patch)) {
      if (!DATA_FIELDS.includes(key)) throw new TypeError("Unsupported cloud field: " + key);
      const value = patch[key];
      if (["journal", "watchlist", "alerts"].includes(key) && !Array.isArray(value)) {
        throw new TypeError(key + " must be an array");
      }
      if (["prac", "profile", "settings"].includes(key) && !isPlainObject(value)) {
        throw new TypeError(key + " must be an object");
      }
    }
    if (new TextEncoder().encode(JSON.stringify(patch)).length > 65536) {
      throw new RangeError("Cloud data exceeds the 64 KiB safety limit");
    }
  }

  async function currentUser() {
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Please sign in to sync K-CYPHER data");
    return data.user;
  }

  async function signUp(email, password, metadata) {
    if (typeof email !== "string" || !email.trim()) throw new TypeError("Enter a valid email");
    if (typeof password !== "string" || password.length < 8) {
      throw new TypeError("Password must contain at least 8 characters");
    }
    const options = {
      emailRedirectTo: global.location.origin + global.location.pathname
    };
    if (metadata && typeof metadata === "object") options.data = metadata;
    return client.auth.signUp({ email: email.trim(), password, options });
  }

  async function signIn(email, password) {
    if (typeof email !== "string" || !email.trim() || typeof password !== "string") {
      throw new TypeError("Enter email and password");
    }
    return client.auth.signInWithPassword({ email: email.trim(), password });
  }

  async function signOut() {
    return client.auth.signOut();
  }

  async function loadCloudData() {
    const user = await currentUser();
    const { data, error } = await client
      .from("user_data")
      .select("prac,journal,profile,watchlist,alerts,settings,updated_at")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    return Object.assign({}, DEFAULTS, data || {});
  }

  async function saveCloudData(patch) {
    validatePatch(patch);
    const user = await currentUser();
    const existing = await loadCloudData();
    const row = Object.assign({}, DEFAULTS, existing, patch, {
      user_id: user.id,
      updated_at: new Date().toISOString()
    });
    const { data, error } = await client
      .from("user_data")
      .upsert(row, { onConflict: "user_id" })
      .select("user_id,updated_at")
      .single();
    if (error) throw error;
    return data;
  }

  function onAuthStateChange(callback) {
    if (typeof callback !== "function") throw new TypeError("callback must be a function");
    return client.auth.onAuthStateChange(callback);
  }

  async function syncWatchlistAndAlertsFromDevice() {
    let watchlist = [];
    let alerts = [];
    try {
      const rawWatchlist = JSON.parse(global.localStorage.getItem("kp_wl") || "[]");
      const rawAlerts = JSON.parse(global.localStorage.getItem("kp_al") || "[]");
      if (Array.isArray(rawWatchlist)) watchlist = rawWatchlist.slice(0, 50);
      if (Array.isArray(rawAlerts)) alerts = rawAlerts.slice(0, 100);
    } catch (_) {
      throw new Error("Device watchlist/alerts could not be read safely");
    }
    return saveCloudData({ watchlist, alerts });
  }

  async function restoreWatchlistAndAlertsToDevice() {
    const data = await loadCloudData();
    global.localStorage.setItem("kp_wl", JSON.stringify(data.watchlist));
    global.localStorage.setItem("kp_al", JSON.stringify(data.alerts));
    return data;
  }

  global.KCypherCloud = Object.freeze({
    client,
    signUp,
    signIn,
    signOut,
    currentUser,
    loadCloudData,
    saveCloudData,
    onAuthStateChange,
    syncWatchlistAndAlertsFromDevice,
    restoreWatchlistAndAlertsToDevice
  });
})(window);

// Load the optional Firebase Web Push module after Supabase auth is ready.
(function () {
  const source = document.currentScript && document.currentScript.src;
  if (!source || document.getElementById("kc-firebase-push-module")) return;
  const script = document.createElement("script");
  script.id = "kc-firebase-push-module";
  script.type = "module";
  script.src = new URL("./firebase-push.js", source).href;
  document.head.appendChild(script);
})();