/**
 * K-CYPHER — Cloudflare Worker API foundation
 * Public market-data endpoints only. No order execution or exchange credentials.
 *
 * Routes:
 *   GET  /health
 *   GET  /api/price?symbol=BTCUSDT
 *
 * Authenticated user-data routes are intentionally not enabled until
 * Firebase ID-token verification and D1 bindings are configured.
 */

const ALLOWED_ORIGINS = new Set([
  "https://kohinoorprime.github.io",
]);
const CACHE_TTL_SECONDS = 30;

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://kohinoorprime.github.io";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function json(request, data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(request),
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json(request, {
        ok: true,
        service: "K-CYPHER API",
        status: "online",
        backendStage: "foundation",
        timestamp: new Date().toISOString(),
      });
    }

    if (url.pathname === "/api/price" && request.method === "GET") {
      const symbol = (url.searchParams.get("symbol") || "BTCUSDT").toUpperCase();
      if (!/^[A-Z0-9]{2,15}USDT$/.test(symbol)) {
        return json(request, { ok: false, error: "Use a valid USDT market symbol, e.g. BTCUSDT" }, 400);
      }

      const cacheKey = new Request(new URL("/cache/price/" + encodeURIComponent(symbol), request.url), { method: "GET" });
      const cache = caches.default;
      const cached = await cache.match(cacheKey);
      if (cached) {
        const headers = new Headers(cached.headers);
        headers.set("X-KC-Cache", "HIT");
        return new Response(cached.body, { status: cached.status, headers });
      }

      try {
        const upstream = await fetch(
          "https://api.binance.com/api/v3/ticker/price?symbol=" + encodeURIComponent(symbol),
          { headers: { Accept: "application/json" } }
        );
        if (!upstream.ok) {
          return json(request, { ok: false, error: "Market data provider returned an error" }, 502);
        }

        const market = await upstream.json();
        const price = Number(market.price);
        if (!Number.isFinite(price) || price <= 0 || market.symbol !== symbol) {
          return json(request, { ok: false, error: "Market data provider returned invalid data" }, 502);
        }

        const response = json(request, {
          ok: true,
          symbol,
          price,
          source: "Binance public spot market data",
          cachedForSeconds: CACHE_TTL_SECONDS,
          timestamp: new Date().toISOString(),
        }, 200, {
          "Cache-Control": "public, max-age=0, s-maxage=" + CACHE_TTL_SECONDS,
          "X-KC-Cache": "MISS",
        });
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      } catch {
        return json(request, { ok: false, error: "Unable to retrieve market data right now" }, 502);
      }
    }

    if (url.pathname.startsWith("/api/v1/")) {
      return json(request, {
        ok: false,
        error: "This endpoint is not enabled yet. Authentication and database configuration are required.",
      }, 503);
    }

    if (request.method !== "GET") {
      return json(request, { ok: false, error: "Method not allowed" }, 405);
    }

    return json(request, {
      ok: false,
      error: "Not found",
      routes: ["/health", "/api/price?symbol=BTCUSDT"],
    }, 404);
  },
};
