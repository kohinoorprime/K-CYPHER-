/* K-PRIME Strategy League.
 * Walk-forward rule evaluation using the shared conservative OHLC backtest simulator.
 * Rankings are research comparisons, never win-probability estimates.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeStrategyLeague = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const finite = Number.isFinite;
  const slug = value => String(value || "strategy").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  function averageTrueRange(candles, period = 14) {
    if (candles.length < period) return null;
    const ranges = candles.map((c, i) => {
      if (!i) return c.high - c.low;
      const previous = candles[i - 1].close;
      return Math.max(c.high - c.low, Math.abs(c.high - previous), Math.abs(c.low - previous));
    });
    const sample = ranges.slice(-period);
    return sample.reduce((sum, value) => sum + value, 0) / sample.length;
  }

  function run(input = {}) {
    const candles = Array.isArray(input.candles) ? input.candles : [];
    const timeframe = input.timeframe || null;
    const strategies = input.strategyEngine;
    const regimes = input.regimeEngine;
    const backtest = input.backtestEngine;
    const holdBars = Number.isInteger(input.holdBars) ? Math.max(2, Math.min(200, input.holdBars)) : 24;
    const maxEvaluations = Number.isInteger(input.maxEvaluations)
      ? Math.max(20, Math.min(1000, input.maxEvaluations)) : 300;
    const feeBpsPerSide = finite(input.feeBpsPerSide) ? input.feeBpsPerSide : 10;
    const slippageBpsPerSide = finite(input.slippageBpsPerSide) ? input.slippageBpsPerSide : 5;

    if (!strategies || typeof strategies.evaluate !== "function" ||
        !regimes || typeof regimes.analyze !== "function" ||
        !backtest || typeof backtest.simulateTrade !== "function" ||
        typeof backtest.summarizeTrades !== "function") {
      return { ready: false, status: "DEPENDENCIES UNAVAILABLE", rankings: [], reason: "Strategy, regime and backtest engines are required." };
    }
    if (candles.length < 80) {
      return { ready: false, status: "DATA INSUFFICIENT", rankings: [], reason: "At least 80 candles are required for a meaningful league run." };
    }

    const start = 59;
    const end = candles.length - holdBars - 1;
    if (end < start) {
      return { ready: false, status: "HISTORY TOO SHORT", rankings: [], reason: "Not enough future candles exist to settle the selected holding horizon." };
    }
    const stride = Math.max(1, Math.ceil((end - start + 1) / maxEvaluations));
    const records = new Map();
    let evaluations = 0;
    let rejectedSignals = 0;

    function getRecord(strategy) {
      const name = strategy.name || strategy.id || "Unnamed strategy";
      const id = strategy.id || slug(name);
      if (!records.has(id)) records.set(id, { id, name, trades: [], regimes: new Map() });
      return records.get(id);
    }

    for (let index = start; index <= end; index += stride) {
      const window = candles.slice(Math.max(0, index - 179), index + 1);
      const regime = regimes.analyze({ candles: window, timeframe });
      const evaluation = strategies.evaluate({ candles: window, regime, timeframe });
      evaluations += 1;
      const candidates = Array.isArray(evaluation.strategies) ? evaluation.strategies : [];
      const atr = averageTrueRange(window, 14);
      if (!(atr > 0)) continue;

      for (const candidate of candidates) {
        const match = String(candidate.status || "").match(/^WATCH\s+(LONG|SHORT)$/);
        if (!match) continue;
        const record = getRecord(candidate);
        if (index < (record.nextAllowedIndex || start)) continue;
        const direction = match[1] === "LONG" ? 1 : -1;
        const entryIndex = index + 1;
        const entryPrice = candles[entryIndex] && candles[entryIndex].open;
        if (!finite(entryPrice) || entryPrice <= 0) {
          rejectedSignals += 1;
          continue;
        }
        const stopDistance = atr * (finite(input.stopAtr) ? input.stopAtr : 1.5);
        const targetDistance = atr * (finite(input.targetAtr) ? input.targetAtr : 2);
        const trade = backtest.simulateTrade({
          candles, entryIndex, direction, entryPrice,
          stopLoss: entryPrice - direction * stopDistance,
          takeProfit: entryPrice + direction * targetDistance,
          maxHoldBars: holdBars,
          feeBpsPerSide, slippageBpsPerSide
        });
        if (!trade) {
          rejectedSignals += 1;
          continue;
        }
        const enriched = Object.assign({}, trade, {
          strategyId: record.id,
          strategyName: record.name,
          regime: regime.regime || "UNAVAILABLE",
          signalIndex: index,
          signalTime: candles[index].time ?? candles[index].timestamp ?? null,
          entryTime: candles[entryIndex].time ?? candles[entryIndex].timestamp ?? null
        });
        record.trades.push(enriched);
        record.nextAllowedIndex = trade.exitIndex + 1;
        if (!record.regimes.has(enriched.regime)) record.regimes.set(enriched.regime, []);
        record.regimes.get(enriched.regime).push(enriched);
      }
    }

    const rankings = [...records.values()].map(record => {
      const summary = backtest.summarizeTrades(record.trades);
      const byRegime = [...record.regimes.entries()].map(([name, trades]) => ({
        regime: name,
        summary: compact(backtest.summarizeTrades(trades)),
        sampleStatus: trades.length < 30 ? "PROVISIONAL" : "SAMPLE SIZE 30+ · FORWARD TEST REQUIRED"
      })).sort((a, b) => b.summary.expectancyR - a.summary.expectancyR);
      return {
        id: record.id,
        name: record.name,
        summary: compact(summary),
        sampleStatus: record.trades.length < 30
          ? "PROVISIONAL"
          : "SAMPLE SIZE 30+ · INDEPENDENT FORWARD TEST REQUIRED",
        byRegime
      };
    });

    rankings.sort((a, b) => {
      const aExp = finite(a.summary.expectancyR) ? a.summary.expectancyR : -Infinity;
      const bExp = finite(b.summary.expectancyR) ? b.summary.expectancyR : -Infinity;
      if (bExp !== aExp) return bExp - aExp;
      if (a.summary.maxDrawdownR !== b.summary.maxDrawdownR) return a.summary.maxDrawdownR - b.summary.maxDrawdownR;
      return b.summary.totalTrades - a.summary.totalTrades;
    });
    rankings.forEach((item, index) => { item.rank = index + 1; });

    return {
      ready: true,
      status: rankings.length ? "RESEARCH COMPARISON READY" : "NO CLOSED STRATEGY TRADES",
      timeframe,
      candleCount: candles.length,
      evaluations,
      stride,
      holdBars,
      rejectedSignals,
      rankingBasis: "Higher net expectancy R first; then lower maximum drawdown R; then larger closed-trade sample. No composite win-probability score is calculated.",
      rankings,
      disclaimer: "League rankings are historical rule-simulation comparisons. Samples below 30 closed trades are provisional; no row is validated for live trading."
    };
  }

  function compact(summary) {
    return {
      totalTrades: summary.totalTrades,
      wins: summary.wins,
      losses: summary.losses,
      breakeven: summary.breakeven,
      winRatePct: summary.winRatePct,
      profitFactor: summary.profitFactor,
      expectancyR: summary.expectancyR,
      maxDrawdownR: summary.maxDrawdownR,
      totalNetR: summary.totalNetR
    };
  }

  return Object.freeze({ run });
});
