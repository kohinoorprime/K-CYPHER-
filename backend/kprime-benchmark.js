(() => {
  'use strict';

  const EXCLUDED_BASES = new Set([
    'USDT', 'USDC', 'BUSD', 'FDUSD', 'TUSD', 'USDE',
    'DAI', 'USDP', 'USTC', 'EUR', 'EURI'
  ]);

  function rankLiquidAssets(coins, tickers, limit = 5) {
    if (!coins || typeof coins !== 'object' || !tickers ||
        typeof tickers !== 'object' || !Number.isInteger(limit) ||
        limit < 1 || limit > 20) return [];

    return Object.keys(coins)
      .filter(symbol => /^[A-Z0-9]{2,20}$/.test(symbol) && !EXCLUDED_BASES.has(symbol))
      .map(symbol => ({
        symbol,
        price: Number(tickers[symbol] && tickers[symbol].p),
        quoteVolume: Number(tickers[symbol] && tickers[symbol].v)
      }))
      .filter(item => Number.isFinite(item.price) && item.price > 0 &&
        Number.isFinite(item.quoteVolume) && item.quoteVolume > 0)
      .sort((a, b) => b.quoteVolume - a.quoteVolume)
      .slice(0, limit);
  }

  function summarizeBenchmark(rows, summarizer) {
    const valid = Array.isArray(rows) ? rows.filter(row =>
      row && row.outOfSample && Array.isArray(row.outOfSample.trades)
    ) : [];
    if (typeof summarizer !== 'function') return null;

    const byInterval = {};
    const bySymbol = {};
    valid.forEach(row => {
      const interval = row.interval;
      const symbol = row.symbol;
      if (!byInterval[interval]) byInterval[interval] = [];
      if (!bySymbol[symbol]) bySymbol[symbol] = [];
      byInterval[interval].push(...row.outOfSample.trades);
      bySymbol[symbol].push(...row.outOfSample.trades);
    });

    const summarizeGroups = groups => Object.fromEntries(
      Object.entries(groups).map(([key, trades]) => [key, summarizer(trades)])
    );
    const allTrades = valid.flatMap(row => row.outOfSample.trades);

    return {
      successfulRuns: valid.length,
      failedRuns: Array.isArray(rows) ? rows.length - valid.length : 0,
      combinedOutOfSample: summarizer(allTrades),
      byInterval: summarizeGroups(byInterval),
      bySymbol: summarizeGroups(bySymbol)
    };
  }

  const api = Object.freeze({ rankLiquidAssets, summarizeBenchmark });
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.KPrimeBenchmark = api;
})();
