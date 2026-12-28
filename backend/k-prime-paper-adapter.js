/* K-PRIME adapter: routes the unified engine's validated signals into
 * an internal paper-performance ledger. It never places orders.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KPrimePaperAdapter = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const STORAGE_KEY = 'kp_kprime_paper_v1';
  const INTERVAL_MS = Object.freeze({
    '1m': 60000, '5m': 300000, '15m': 900000,
    '1h': 3600000, '4h': 14400000, '1d': 86400000
  });
  const safeRows = storage => {
    try {
      const rows = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(rows) ? rows.filter(row => row && typeof row === 'object') : [];
    } catch (_) { return []; }
  };
  const saveRows = (storage, rows) => storage.setItem(STORAGE_KEY, JSON.stringify(rows.slice(0, 300)));

  function queueSignal(input, deps = {}) {
    const paper = deps.paper || (typeof window !== 'undefined' && window.KPrimePaper);
    const storage = deps.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const now = deps.now == null ? Date.now() : Number(deps.now);
    if (!paper || !storage || !input || !input.analysis || !Number.isFinite(now)) return null;
    const result = input.analysis, risk = result.risk;
    if (!result.ready || !['BUY', 'SELL'].includes(result.signal) || !risk ||
        !Number.isFinite(risk.entry) || !Number.isFinite(risk.stopLoss) ||
        !Number.isFinite(risk.target1)) return null;
    const direction = result.signal === 'BUY' ? 1 : -1;
    const symbol = String(input.symbol || '').trim().toUpperCase();
    const interval = input.interval;
    const step = INTERVAL_MS[interval];
    if (!/^[A-Z0-9]{2,20}$/.test(symbol) || !step) return null;
    const rows = safeRows(storage);
    const duplicate = rows.find(row => row.symbol === symbol && row.interval === interval &&
      row.direction === direction && now - Number(row.createdAt) >= 0 &&
      now - Number(row.createdAt) < 30 * 60000 && row.status !== 'skipped');
    if (duplicate) return { queued: false, reason: 'duplicate', record: duplicate };
    const signalId = [symbol, interval, direction, now].join('-');
    let riskPlan = null;
    const riskEngine = deps.risk || (typeof window !== 'undefined' && window.KPrimeRisk);
    if (riskEngine && input.riskConfig) {
      riskPlan = riskEngine.calculatePosition(Object.assign({}, input.riskConfig, {
        direction: result.signal,
        entry: risk.entry,
        stopLoss: risk.stopLoss,
        target1: risk.target1
      }));
      if (!riskPlan || !riskPlan.ready) {
        return { queued: false, reason: 'risk_blocked', errors: riskPlan && riskPlan.errors || ['Risk engine unavailable.'] };
      }
    }
    const record = paper.createRecord({
      signalId, symbol, interval, direction,
      signalPrice: risk.entry, stopLoss: risk.stopLoss,
      takeProfit: risk.target1, score: result.confidence,
      feedMode: input.feedMode === 'live' ? 'live' : 'offline'
    }, {
      now,
      feeBpsPerSide: input.feeBpsPerSide == null ? 10 : input.feeBpsPerSide,
      slippageBpsPerSide: input.slippageBpsPerSide == null ? 5 : input.slippageBpsPerSide,
      maxHoldBars: input.maxHoldBars == null ? 24 : input.maxHoldBars
    });
    if (!record) return null;
    if (riskPlan) {
      record.riskPlan = {
        quantity: riskPlan.quantity,
        notional: riskPlan.notional,
        riskBudget: riskPlan.riskBudget,
        estimatedRiskAmount: riskPlan.estimatedRiskAmount,
        netRewardRiskRatio: riskPlan.netRewardRiskRatio,
        leverage: riskPlan.leverage,
        warnings: riskPlan.warnings
      };
    }
    rows.unshift(record);
    saveRows(storage, rows);
    return { queued: true, record };
  }

  async function refresh(deps = {}) {
    const paper = deps.paper || (typeof window !== 'undefined' && window.KPrimePaper);
    const history = deps.history || (typeof window !== 'undefined' && window.KPrimeHistory);
    const storage = deps.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const now = deps.now == null ? Date.now() : Number(deps.now);
    if (!paper || !history || !storage || !Number.isFinite(now)) return { updated: 0, failed: 0 };
    let rows = safeRows(storage), updated = 0, failed = 0;
    const groups = new Map();
    rows.filter(row => ['pending', 'open'].includes(row.status)).forEach(row => {
      const key = row.symbol + '|' + row.interval;
      if (!groups.has(key)) groups.set(key, { symbol: row.symbol, interval: row.interval });
    });
    for (const group of groups.values()) {
      const step = INTERVAL_MS[group.interval];
      try {
        const loaded = await history.fetchHistoricalCandles({
          symbol: group.symbol, interval: group.interval,
          days: Math.min(35, Math.max(2, Math.ceil(27 * step / 86400000) + 1)),
          maxPages: 30, pageLimit: 1000, pauseMs: 100, now
        });
        if (!loaded || !loaded.ok) { failed += 1; continue; }
        rows = paper.advanceRecords(rows, loaded.candles, {
          now, symbol: group.symbol, interval: group.interval
        });
        updated += 1;
      } catch (_) { failed += 1; }
    }
    saveRows(storage, rows);
    return { updated, failed, summary: paper.summarize(rows) };
  }

  function snapshot(deps = {}) {
    const paper = deps.paper || (typeof window !== 'undefined' && window.KPrimePaper);
    const storage = deps.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const rows = storage ? safeRows(storage) : [];
    return { records: rows, summary: paper ? paper.summarize(rows) : null };
  }

  return Object.freeze({ queueSignal, refresh, snapshot, STORAGE_KEY });
});
