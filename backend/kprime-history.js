(() => {
  'use strict';

  const INTERVAL_MS = Object.freeze({
    '1m': 60_000,
    '5m': 300_000,
    '15m': 900_000,
    '1h': 3_600_000,
    '4h': 14_400_000,
    '1d': 86_400_000
  });
  const HOSTS = Object.freeze([
    'https://data-api.binance.vision',
    'https://api.binance.com',
    'https://api1.binance.com'
  ]);

  const positive = value => Number.isFinite(value) && value > 0;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  function parseRows(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.map(row => {
      if (!Array.isArray(row) || row.length < 6) return null;
      const time = Number(row[0]);
      const open = Number(row[1]);
      const high = Number(row[2]);
      const low = Number(row[3]);
      const close = Number(row[4]);
      const volume = Number(row[5]);
      if (!Number.isFinite(time) || time < 0 || !positive(open) || !positive(high) ||
          !positive(low) || !positive(close) || !Number.isFinite(volume) ||
          volume < 0 || high < low || high < open || high < close ||
          low > open || low > close) return null;
      const tradeCount = row.length > 8 ? Number(row[8]) : null;
      const takerBuyBaseRaw = row.length > 9 ? Number(row[9]) : null;
      const takerBuyQuoteRaw = row.length > 10 ? Number(row[10]) : null;
      const takerBuyBaseVolume = Number.isFinite(takerBuyBaseRaw) && takerBuyBaseRaw >= 0 &&
        takerBuyBaseRaw <= volume + Math.max(1e-12, volume * 1e-9)
        ? Math.min(volume, takerBuyBaseRaw) : null;
      const takerBuyQuoteVolume = Number.isFinite(takerBuyQuoteRaw) && takerBuyQuoteRaw >= 0
        ? takerBuyQuoteRaw : null;
      return {
        time, open, high, low, close, volume,
        tradeCount: Number.isInteger(tradeCount) && tradeCount >= 0 ? tradeCount : null,
        takerBuyBaseVolume, takerBuyQuoteVolume
      };
    }).filter(Boolean);
  }

  async function fetchHistoricalCandles(options = {}) {
    const {
      symbol,
      interval,
      days = 90,
      maxPages = 30,
      pageLimit = 1000,
      pauseMs = 120,
      now = Date.now(),
      fetchImpl = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
      hosts = HOSTS,
      timeoutMs = 10_000
    } = options;

    const cleanSymbol = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
    const step = INTERVAL_MS[interval];
    if (!/^[A-Z0-9]{2,20}$/.test(cleanSymbol) || !step ||
        !Number.isFinite(days) || days < 1 || days > 365 ||
        !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 30 ||
        !Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > 1000 ||
        !Number.isFinite(pauseMs) || pauseMs < 0 || pauseMs > 5000 ||
        !Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30000 ||
        !Array.isArray(hosts) || hosts.length < 1 ||
        typeof fetchImpl !== 'function') {
      return { ok: false, error: 'invalid_options', candles: [], pageCount: 0 };
    }

    // End at the last fully closed interval to avoid counting a still-forming candle.
    const endTime = Math.floor(now / step) * step - 1;
    const requestedStart = Math.max(0, endTime - days * 86_400_000 + 1);
    let cursor = requestedStart;
    const byTime = new Map();
    let pageCount = 0;
    let provider = null;
    let truncated = false;

    for (let page = 0; page < maxPages && cursor <= endTime; page += 1) {
      let pageRows = null;
      let rawPageRows = null;
      let pageHost = null;
      let lastError = null;

      for (const host of hosts) {
        let controller = null;
        let timeout = null;
        try {
          if (typeof AbortController === 'function') {
            controller = new AbortController();
            timeout = setTimeout(() => controller.abort(), timeoutMs);
          }
          const baseUrl = String(host).replace(/\/+$/, '');
          const query = [
            ['symbol', cleanSymbol + 'USDT'],
            ['interval', interval],
            ['startTime', String(cursor)],
            ['endTime', String(endTime)],
            ['limit', String(pageLimit)]
          ].map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value)).join('&');
          const url = baseUrl + '/api/v3/klines?' + query;
          const response = await fetchImpl(url, controller ? { signal: controller.signal } : {});
          if (!response || response.ok === false) {
            throw new Error('http_' + (response ? response.status : 'no_response'));
          }
          const body = await response.json();
          if (!Array.isArray(body)) throw new Error('invalid_response');
          rawPageRows = body;
          pageRows = parseRows(body);
          pageHost = host;
          break;
        } catch (error) {
          lastError = error;
        } finally {
          if (timeout) clearTimeout(timeout);
        }
      }

      if (pageRows === null) {
        return {
          ok: false,
          error: lastError ? String(lastError.message || lastError) : 'provider_unavailable',
          candles: [...byTime.values()].sort((a, b) => a.time - b.time),
          pageCount,
          provider
        };
      }

      pageCount += 1;
      provider = pageHost;
      const rawRows = Array.isArray(rawPageRows) ? rawPageRows : [];
      if (!rawRows.length) break;

      let newestRawTime = cursor - 1;
      rawRows.forEach(row => {
        const rawTime = Array.isArray(row) ? Number(row[0]) : NaN;
        if (Number.isFinite(rawTime)) newestRawTime = Math.max(newestRawTime, rawTime);
      });
      pageRows.forEach(candle => byTime.set(candle.time, candle));
      if (newestRawTime < cursor) break;
      // The next candle would start beyond the last fully closed interval.
      // Stop here instead of making an unnecessary empty pagination request.
      if (newestRawTime + step > endTime) break;
      // Advance by 1 ms, not a full interval: a full page can split duplicate
      // raw timestamps across pages (for example, when an invalid row precedes
      // a valid row with the same open time). The map deduplicates overlaps.
      cursor = newestRawTime + 1;

      if (rawRows.length < pageLimit) break;
      if (page < maxPages - 1 && cursor <= endTime && pauseMs > 0) await sleep(pauseMs);
      if (page === maxPages - 1 && cursor <= endTime) truncated = true;
    }

    const candles = [...byTime.values()].sort((a, b) => a.time - b.time);
    const firstTime = candles.length ? candles[0].time : null;
    const lastTime = candles.length ? candles[candles.length - 1].time : null;
    const coveredDays = firstTime == null || lastTime == null
      ? 0
      : Math.max(0, (lastTime - firstTime + step) / 86_400_000);

    return {
      ok: candles.length > 0,
      error: candles.length ? null : 'no_candles',
      symbol: cleanSymbol,
      interval,
      requestedDays: days,
      startTime: firstTime,
      endTime: lastTime,
      coveredDays,
      candleCount: candles.length,
      pageCount,
      provider,
      truncated,
      candles
    };
  }

  const api = Object.freeze({ fetchHistoricalCandles, INTERVAL_MS });
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.KPrimeHistory = api;
})();
