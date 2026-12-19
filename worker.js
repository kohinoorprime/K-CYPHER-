/**
 * KOHINOOR CYPHER — Cloudflare Worker API
 * Public market-data only. No trading or order execution.
 *
 * Routes:
 *   GET /health
 *   GET /api/price?symbol=BTCUSDT
 */

const ALLOWED_ORIGIN = "https://kohinoorprime.github.io";
const CACHE_TTL_SECONDS = 30;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    if (request.method !== "GET") {
      return json({ ok: false, error: "Method not allowed" }, 405);
    }

    if (url.pathname === "/health") {
      return json({
        ok: true,
        service: "KOHINOOR CYPHER API",
        status: "online",
        timestamp: new Date().toISOString(),
      });
    }

    if (url.pathname === "/api/price") {
      const symbol = (url.searchParams.get("symbol") || "BTCUSDT").toUpperCase();

      if (!/^[A-Z0-9]{2,15}USDT$/.test(symbol)) {
        return json({ ok: false, error: "Use a valid USDT market symbol, e.g. BTCUSDT" }, 400);
      }

      const cacheUrl = new URL(request.url);
      const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
      const cache = caches.default;

      const cached = await cache.match(cacheKey);
      if (cached) {
        const headers = new Headers(cached.headers);
        headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
        headers.set("X-KC-Cache", "HIT");
        return new Response(cached.body, { status: cached.status, headers });
      }

      try {
        const upstream = await fetch(
          "https://api.binance.com/api/v3/ticker/price?symbol=" + encodeURIComponent(symbol),
          { headers: { "Accept": "application/json" } }
        );

        if (!upstream.ok) {
          return json({ ok: false, error: "Market data provider returned an error", providerStatus: upstream.status }, 502);
        }

        const market = await upstream.json();
        const payload = {
          ok: true,
          symbol: market.symbol,
          price: Number(market.price),
          source: "Binance public spot market data",
          cachedForSeconds: CACHE_TTL_SECONDS,
          timestamp: new Date().toISOString(),
        };

        const response = json(payload, 200, {
          "Cache-Control": "public, max-age=0, s-maxage=" + CACHE_TTL_SECONDS,
          "X-KC-Cache": "MISS",
        });

        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      } catch (error) {
        return json({ ok: false, error: "Unable to retrieve market data right now" }, 502);
      }
    }

    return json({
      ok: false,
      error: "Not found",
      routes: ["/health", "/api/price?symbol=BTCUSDT"],
    }, 404);
  },
};
