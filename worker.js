/**
 * K-CYPHER — Cloudflare Worker API
 * Public market data + Firebase-authenticated, user-owned cloud data.
 * No exchange credentials or trade execution.
 */
const ALLOWED_ORIGINS = new Set(["https://kohinoorprime.github.io"]);
const CACHE_TTL_SECONDS = 30;
const MAX_BODY_BYTES = 16 * 1024;
const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://kohinoorprime.github.io",
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}
function json(request, data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(request), ...extraHeaders },
  });
}
function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function decodeJsonPart(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}
async function firebaseKeys() {
  const cache = caches.default;
  const cacheKey = new Request(FIREBASE_JWKS_URL);
  const cached = await cache.match(cacheKey);
  if (cached) return cached.json();
  const response = await fetch(FIREBASE_JWKS_URL, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Firebase signing keys unavailable");
  const data = await response.json();
  const copy = new Response(JSON.stringify(data), { headers: { "Cache-Control": "public, max-age=3600" } });
  await cache.put(cacheKey, copy);
  return data;
}
async function verifyFirebaseToken(request, env) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer ([A-Za-z0-9._~-]+)$/);
  if (!match || !env.FIREBASE_PROJECT_ID) throw new Error("Unauthorized");
  const parts = match[1].split(".");
  if (parts.length !== 3) throw new Error("Unauthorized");

  const headerPart = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (headerPart.alg !== "RS256" || typeof headerPart.kid !== "string") throw new Error("Unauthorized");

  const now = Math.floor(Date.now() / 1000);
  const projectId = env.FIREBASE_PROJECT_ID;
  if (claims.aud !== projectId ||
      claims.iss !== "https://securetoken.google.com/" + projectId ||
      typeof claims.sub !== "string" || claims.sub.length < 1 || claims.sub.length > 128 ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 60 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 60) {
    throw new Error("Unauthorized");
  }

  const keySet = await firebaseKeys();
  const jwk = keySet.keys?.find(key => key.kid === headerPart.kid && key.kty === "RSA");
  if (!jwk) throw new Error("Unauthorized");
  const publicKey = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1])
  );
  if (!valid) throw new Error("Unauthorized");
  return { uid: claims.sub, email: typeof claims.email === "string" ? claims.email.slice(0, 254) : null };
}
async function readJson(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_BODY_BYTES) throw new Error("Payload too large");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new Error("Payload too large");
  try { return JSON.parse(text); } catch { throw new Error("Invalid JSON"); }
}
async function ensureUser(db, user) {
  await db.prepare(
    "INSERT INTO users (firebase_uid, email) VALUES (?, ?) ON CONFLICT(firebase_uid) DO UPDATE SET email=excluded.email, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')"
  ).bind(user.uid, user.email).run();
}
async function userDataRoute(request, env, url) {
  if (!env.DB || !env.FIREBASE_PROJECT_ID) {
    return json(request, { ok: false, error: "Backend authentication/database is not configured" }, 503);
  }
  let user;
  try { user = await verifyFirebaseToken(request, env); }
  catch { return json(request, { ok: false, error: "Valid Firebase sign-in required" }, 401); }

  const db = env.DB;
  await ensureUser(db, user);

  if (url.pathname === "/api/v1/me/watchlist") {
    if (request.method === "GET") {
      const result = await db.prepare("SELECT symbol, sort_order FROM watchlist WHERE firebase_uid=? ORDER BY sort_order, symbol").bind(user.uid).all();
      return json(request, { ok: true, watchlist: result.results || [] });
    }
    if (request.method === "PUT") {
      let body;
      try { body = await readJson(request); } catch (e) { return json(request, { ok: false, error: e.message }, e.message === "Payload too large" ? 413 : 400); }
      if (!Array.isArray(body.watchlist) || body.watchlist.length > 100 ||
          body.watchlist.some(x => !x || typeof x.symbol !== "string" || !/^[A-Z0-9]{2,15}USDT$/.test(x.symbol))) {
        return json(request, { ok: false, error: "watchlist must contain up to 100 valid USDT symbols" }, 400);
      }
      const unique = [...new Map(body.watchlist.map(x => [x.symbol, x])).values()];
      const statements = [db.prepare("DELETE FROM watchlist WHERE firebase_uid=?").bind(user.uid)];
      unique.forEach((item, index) => statements.push(
        db.prepare("INSERT INTO watchlist(firebase_uid,symbol,sort_order) VALUES(?,?,?)").bind(user.uid, item.symbol, index)
      ));
      await db.batch(statements);
      return json(request, { ok: true, count: unique.length });
    }
  }

  if (url.pathname === "/api/v1/me/alerts") {
    if (request.method === "GET") {
      const result = await db.prepare("SELECT id,symbol,condition,target_price,enabled,created_at,updated_at FROM alerts WHERE firebase_uid=? ORDER BY created_at DESC").bind(user.uid).all();
      return json(request, { ok: true, alerts: result.results || [] });
    }
    if (request.method === "PUT") {
      let body;
      try { body = await readJson(request); } catch (e) { return json(request, { ok: false, error: e.message }, e.message === "Payload too large" ? 413 : 400); }
      if (!Array.isArray(body.alerts) || body.alerts.length > 100 ||
          body.alerts.some(a => !a || typeof a.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(a.id) ||
            typeof a.symbol !== "string" || !/^[A-Z0-9]{2,15}USDT$/.test(a.symbol) ||
            !["above", "below"].includes(a.condition) || !Number.isFinite(a.target_price) ||
            a.target_price <= 0 || (a.enabled !== undefined && typeof a.enabled !== "boolean"))) {
        return json(request, { ok: false, error: "alerts must contain up to 100 valid alert records" }, 400);
      }
      const statements = [db.prepare("DELETE FROM alerts WHERE firebase_uid=?").bind(user.uid)];
      for (const a of body.alerts) statements.push(
        db.prepare("INSERT INTO alerts(id,firebase_uid,symbol,condition,target_price,enabled) VALUES(?,?,?,?,?,?)")
          .bind(a.id, user.uid, a.symbol, a.condition, a.target_price, a.enabled === false ? 0 : 1)
      );
      await db.batch(statements);
      return json(request, { ok: true, count: body.alerts.length });
    }
  }

  if (url.pathname === "/api/v1/me/settings") {
    if (request.method === "GET") {
      const row = await db.prepare("SELECT settings_json,updated_at FROM user_settings WHERE firebase_uid=?").bind(user.uid).first();
      return json(request, { ok: true, settings: row ? JSON.parse(row.settings_json) : {}, updated_at: row?.updated_at || null });
    }
    if (request.method === "PUT") {
      let body;
      try { body = await readJson(request); } catch (e) { return json(request, { ok: false, error: e.message }, e.message === "Payload too large" ? 413 : 400); }
      if (!body || typeof body.settings !== "object" || Array.isArray(body.settings) || body.settings === null) {
        return json(request, { ok: false, error: "settings must be a JSON object" }, 400);
      }
      await db.prepare(
        "INSERT INTO user_settings(firebase_uid,settings_json) VALUES(?,?) ON CONFLICT(firebase_uid) DO UPDATE SET settings_json=excluded.settings_json,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')"
      ).bind(user.uid, JSON.stringify(body.settings)).run();
      return json(request, { ok: true });
    }
  }
  return json(request, { ok: false, error: "Method not allowed" }, 405);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request) });

    if (url.pathname === "/health" && request.method === "GET") {
      return json(request, { ok: true, service: "K-CYPHER API", status: "online", backendStage: "authenticated-data-foundation", timestamp: new Date().toISOString() });
    }
    if (url.pathname === "/api/price" && request.method === "GET") {
      const symbol = (url.searchParams.get("symbol") || "BTCUSDT").toUpperCase();
      if (!/^[A-Z0-9]{2,15}USDT$/.test(symbol)) return json(request, { ok: false, error: "Use a valid USDT market symbol, e.g. BTCUSDT" }, 400);
      const cacheKey = new Request(new URL("/cache/price/" + encodeURIComponent(symbol), request.url), { method: "GET" });
      const cache = caches.default;
      const cached = await cache.match(cacheKey);
      if (cached) {
        const headers = new Headers(cached.headers);
        headers.set("X-KC-Cache", "HIT");
        return new Response(cached.body, { status: cached.status, headers });
      }
      try {
        const upstream = await fetch("https://api.binance.com/api/v3/ticker/price?symbol=" + encodeURIComponent(symbol), { headers: { Accept: "application/json" } });
        if (!upstream.ok) return json(request, { ok: false, error: "Market data provider returned an error" }, 502);
        const market = await upstream.json();
        const price = Number(market.price);
        if (!Number.isFinite(price) || price <= 0 || market.symbol !== symbol) return json(request, { ok: false, error: "Market data provider returned invalid data" }, 502);
        const response = json(request, { ok: true, symbol, price, source: "Binance public spot market data", cachedForSeconds: CACHE_TTL_SECONDS, timestamp: new Date().toISOString() }, 200, {
          "Cache-Control": "public, max-age=0, s-maxage=" + CACHE_TTL_SECONDS, "X-KC-Cache": "MISS",
        });
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      } catch {
        return json(request, { ok: false, error: "Unable to retrieve market data right now" }, 502);
      }
    }
    if (url.pathname.startsWith("/api/v1/me/")) {
      if (!["GET", "PUT"].includes(request.method)) return json(request, { ok: false, error: "Method not allowed" }, 405);
      try { return await userDataRoute(request, env, url); }
      catch { return json(request, { ok: false, error: "Backend request failed" }, 500); }
    }
    if (request.method !== "GET") return json(request, { ok: false, error: "Method not allowed" }, 405);
    return json(request, { ok: false, error: "Not found", routes: ["/health", "/api/price?symbol=BTCUSDT", "/api/v1/me/watchlist", "/api/v1/me/alerts", "/api/v1/me/settings"] }, 404);
  },
};
