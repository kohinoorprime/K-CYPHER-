/* K-PRIME Shadow Mode.
 * Records candidate signals locally and settles them only after future candles close.
 * No exchange connection, order placement or modification of the production signal engine.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeShadowMode = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const DEFAULT_KEY = "kprime_shadow_observations_v1";
  const finite = Number.isFinite;
  const timeMs = value => {
    if (value == null || value === "") return null;
    const numeric = Number(value);
    if (!finite(numeric) || numeric < 0) return null;
    return numeric < 1e12 ? numeric * 1000 : numeric;
  };
  const slug = value => String(value || "candidate").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  function load(storage, key = DEFAULT_KEY) {
    if (!storage || typeof storage.getItem !== "function") return [];
    try {
      const parsed = JSON.parse(storage.getItem(key) || "[]");
      return Array.isArray(parsed) ? parsed.filter(item => item && item.id && item.status) : [];
    } catch (_) {
      return [];
    }
  }

  function save(storage, observations, key = DEFAULT_KEY) {
    if (!storage || typeof storage.setItem !== "function") return false;
    try {
      storage.setItem(key, JSON.stringify(observations.slice(-300)));
      return true;
    } catch (_) {
      return false;
    }
  }

  function settle(observations, candles, backtestEngine, options = {}) {
    const holdBars = Number.isInteger(options.maxHoldBars)
      ? Math.max(2, Math.min(200, options.maxHoldBars)) : 24;
    const intervalMs = finite(options.intervalMs) ? options.intervalMs : null;
    const updated = observations.map(item => {
      if (item.status !== "PENDING") return item;
      const signalTime = timeMs(item.signalTime);
      const signalIndex = candles.findIndex(c => timeMs(c && (c.time ?? c.timestamp)) === signalTime);
      if (signalIndex < 0 || signalIndex + 1 >= candles.length) return item;
      const entryIndex = signalIndex + 1;
      const itemHoldBars = Number.isInteger(item.maxHoldBars)
        ? Math.max(2, Math.min(200, item.maxHoldBars)) : holdBars;
      const signalCandle = candles[signalIndex];
      const entryCandle = candles[entryIndex];
      const signalStamp = timeMs(signalCandle.time ?? signalCandle.timestamp);
      const entryStamp = timeMs(entryCandle.time ?? entryCandle.timestamp);
      if (intervalMs && (signalStamp == null || entryStamp - signalStamp !== intervalMs)) {
        return Object.assign({}, item, { status: "INVALID", reason: "Next candle is not aligned to the selected timeframe." });
      }
      if (entryIndex + itemHoldBars > candles.length) return item;
      if (!backtestEngine || typeof backtestEngine.simulateTrade !== "function") return item;
      const entryPrice = Number(entryCandle.open);
      const direction = item.direction === "LONG" ? 1 : -1;
      const stopDistance = Number(item.stopDistance);
      const targetDistance = Number(item.targetDistance);
      if (!(entryPrice > 0 && stopDistance > 0 && targetDistance > 0)) {
        return Object.assign({}, item, { status: "INVALID", reason: "Stored shadow risk parameters are invalid." });
      }
      const trade = backtestEngine.simulateTrade({
        candles, entryIndex, direction, entryPrice,
        stopLoss: entryPrice - direction * stopDistance,
        takeProfit: entryPrice + direction * targetDistance,
        maxHoldBars: itemHoldBars,
        feeBpsPerSide: finite(options.feeBpsPerSide) ? options.feeBpsPerSide : 10,
        slippageBpsPerSide: finite(options.slippageBpsPerSide) ? options.slippageBpsPerSide : 5
      });
      if (!trade) return Object.assign({}, item, { status: "INVALID", reason: "Shadow trade could not be simulated from the validated OHLC window." });
      return Object.assign({}, item, {
        status: "CLOSED",
        entryIndex,
        entryTime: entryStamp,
        entryPrice: trade.entryPrice,
        exitTime: timeMs(candles[trade.exitIndex].time ?? candles[trade.exitIndex].timestamp),
        exitPrice: trade.exitPrice,
        exitReason: trade.exitReason,
        outcome: trade.outcome,
        netR: trade.netR,
        feeCostR: trade.feeCostR,
        slippageCostR: trade.slippageCostR,
        settledAt: finite(options.asOfMs) ? options.asOfMs : Date.now(),
        reason: "Settled from later closed candles using the conservative paper/backtest simulator."
      });
    });
    return updated;
  }

  function createCandidates(input = {}) {
    const candles = Array.isArray(input.candles) ? input.candles : [];
    const last = candles[candles.length - 1];
    const signalTime = last && timeMs(last.time ?? last.timestamp);
    const atr = Number(input.atr);
    const trust = input.trust || {};
    if (!last || signalTime == null || !(atr > 0) || trust.status === "BLOCKED" || trust.ready === false) return [];
    const symbol = String(input.symbol || "UNKNOWN").toUpperCase();
    const timeframe = input.timeframe || "UNKNOWN";
    const candidates = [];

    const add = (source, name, direction, stopDistance, targetDistance) => {
      if (!direction || !(stopDistance > 0) || !(targetDistance > 0)) return;
      const id = [symbol, timeframe, signalTime, source, slug(name)].join(":");
      candidates.push({
        id, symbol, timeframe, source, name, direction,
        signalTime,
        referenceClose: Number(last.close),
        stopDistance, targetDistance,
        regime: input.regime && input.regime.regime || "UNAVAILABLE",
        dataTrust: trust.status || "UNAVAILABLE",
        dataTrustScore: finite(trust.score) ? trust.score : null,
        engineVersion: input.engineVersion || "k-prime-shadow-v1",
        status: "PENDING",
        createdAt: finite(input.asOfMs) ? input.asOfMs : Date.now(),
        maxHoldBars: Number.isInteger(input.maxHoldBars) ? input.maxHoldBars : 24
      });
    };

    const signal = input.signal || {};
    const side = signal.signal === "BUY" ? "LONG" : signal.signal === "SELL" ? "SHORT" : null;
    const signalRisk = signal.risk || {};
    if (side) {
      const stopDistance = Math.abs(Number(signalRisk.entry) - Number(signalRisk.stopLoss));
      const targetDistance = Math.abs(Number(signalRisk.target1) - Number(signalRisk.entry));
      add("CORE_ENGINE", "Current K-PRIME Signal", side,
        stopDistance > 0 ? stopDistance : atr * 1.5,
        targetDistance > 0 ? targetDistance : atr * 2);
    }

    const strategyRows = input.strategies && Array.isArray(input.strategies.strategies)
      ? input.strategies.strategies : [];
    for (const strategy of strategyRows) {
      const match = String(strategy.status || "").match(/^WATCH\s+(LONG|SHORT)$/);
      if (!match) continue;
      add("STRATEGY", strategy.name || strategy.id || "Unnamed strategy",
        match[1], atr * 1.5, atr * 2);
    }
    return candidates;
  }

  function process(input = {}) {
    const storage = input.storage || null;
    const key = input.storageKey || DEFAULT_KEY;
    const backtestEngine = input.backtestEngine;
    const before = Array.isArray(input.observations) ? input.observations : load(storage, key);
    const holdBars = Number.isInteger(input.maxHoldBars) ? input.maxHoldBars : 24;
    const trust = input.trust || {};
    const dataAllowsSettlement = trust.status !== "BLOCKED" && trust.ready !== false;
    const settled = dataAllowsSettlement ? settle(before, input.candles || [], backtestEngine, {
      maxHoldBars: holdBars,
      intervalMs: input.intervalMs,
      feeBpsPerSide: input.feeBpsPerSide,
      slippageBpsPerSide: input.slippageBpsPerSide,
      asOfMs: input.asOfMs
    }) : before.slice();
    const existing = new Set(settled.map(item => item.id));
    const added = createCandidates(Object.assign({}, input, { maxHoldBars: holdBars }))
      .filter(item => !existing.has(item.id));
    const observations = settled.concat(added).slice(-300);
    const saved = save(storage, observations, key);
    const closed = observations.filter(item => item.status === "CLOSED");
    const pending = observations.filter(item => item.status === "PENDING");
    const invalid = observations.filter(item => item.status === "INVALID");
    return {
      observations,
      addedCount: added.length,
      closedCount: closed.length,
      pendingCount: pending.length,
      invalidCount: invalid.length,
      saved,
      storage: saved ? "LOCAL DEVICE STORAGE" : "SESSION ONLY · STORAGE UNAVAILABLE",
      recent: observations.slice(-12).reverse(),
      disclaimer: "Shadow Mode is an isolated local simulation. It does not place or manage exchange orders."
    };
  }

  return Object.freeze({ load, save, settle, createCandidates, process, DEFAULT_KEY });
});
