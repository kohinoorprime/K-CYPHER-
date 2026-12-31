import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const Engine = require("../backend/k-prime-engine.js");
const History = require("../backend/kprime-history.js");

const SYMBOLS = ["BTC", "ETH", "BNB", "SOL", "XRP"];
const INTERVAL = "1h";
const now = Date.now();
const results = [];

for (const symbol of SYMBOLS) {
  try {
    const history = await History.fetchHistoricalCandles({
      symbol,
      interval: INTERVAL,
      days: 90,
      maxPages: 3,
      pageLimit: 1000,
      pauseMs: 180,
      now,
      timeoutMs: 10000
    });

    if (!history.ok || history.candles.length < Engine.MIN_CANDLES) {
      results.push({
        symbol, status: "DATA_UNAVAILABLE",
        error: history.error || "insufficient_candles",
        candleCount: history.candles?.length || 0,
        provider: history.provider || null
      });
      continue;
    }

    const last = history.candles[history.candles.length - 1];
    const ageMs = now - (last.time + History.INTERVAL_MS[INTERVAL]);
    if (ageMs > 3 * History.INTERVAL_MS[INTERVAL]) {
      results.push({
        symbol, status: "STALE_DATA", candleCount: history.candles.length,
        lastCandleTime: last.time, ageMs, provider: history.provider
      });
      continue;
    }

    const signal = Engine.analyze(history.candles);
    const performance = {};
    for (const days of [7, 30, 90]) {
      const cutoff = now - days * 86400000;
      const windowCandles = history.candles.filter(c => c.time >= cutoff);
      if (windowCandles.length < Engine.MIN_CANDLES + 2) {
        performance[days + "d"] = { status: "INSUFFICIENT_HISTORY", candleCount: windowCandles.length };
        continue;
      }
      const tested = Engine.backtest(windowCandles, { holdingPeriod: 24 });
      const summary = tested.summary;
      const totalClosed = summary.totalTrades;
      performance[days + "d"] = {
        status: "OK",
        totalTrades: totalClosed,
        wins: summary.wins,
        losses: summary.losses,
        timeouts: summary.timeouts,
        winRatePct: totalClosed ? Number((summary.wins / totalClosed * 100).toFixed(2)) : null,
        decisiveWinRatePct: summary.winRatePct,
        netR: summary.netR,
        profitFactor: summary.profitFactor,
        maxDrawdownR: summary.maxDrawdownR,
        feesIncluded: false
      };
    }
    results.push({
      symbol,
      status: "OK",
      signal: signal.signal,
      confidence: signal.confidence,
      setupScore: signal.setupScore,
      close: last.close,
      candleCount: history.candles.length,
      lastCandleTime: last.time,
      dataAgeMinutes: Math.round(ageMs / 60000),
      provider: history.provider,
      indicators: signal.indicators,
      risk: signal.risk,
      reasons: signal.reasons,
      performance,
      disclaimer: signal.disclaimer
    });
  } catch (error) {
    results.push({ symbol, status: "ERROR", error: String(error?.message || error) });
  }
}

const report = {
  mode: "paper_simulation_only",
  generatedAt: new Date(now).toISOString(),
  interval: INTERVAL,
  symbols: SYMBOLS,
  liveOrdersPlaced: false,
  successfulSymbols: results.filter(x => x.status === "OK").length,
  failedSymbols: results.filter(x => x.status !== "OK").length,
  results
};

mkdirSync("signal-test-results", { recursive: true });
const reportPath = "signal-test-results/hourly-paper-signal-report.json";
writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");

const lines = [
  "## K-CYPHER hourly paper signal check",
  "",
  "- Mode: **Paper/simulation only** — no orders are placed.",
  "- Generated: " + report.generatedAt,
  "- Candle interval: " + INTERVAL,
  "- Symbols: " + SYMBOLS.join(", "),
  "- Successful data checks: " + report.successfulSymbols + "/" + SYMBOLS.length,
  "",
  "| Symbol | Data | Signal | 7d Win % | 30d Win % | 90d Win % |",
  "|---|---|---:|---:|---:|---:|"
];
for (const item of results) {
  const p = item.performance || {};
  const pct = key => p[key]?.status === "OK" && Number.isFinite(p[key].winRatePct) ? p[key].winRatePct + "%" : "—";
  lines.push("| " + item.symbol + " | " + item.status + " | " +
    (item.signal || "—") + " | " + pct("7d") + " | " + pct("30d") + " | " + pct("90d") + " |");
}
lines.push("", "Primary win rate = wins / all closed trades; timeouts count as non-wins. Decisive-only win rate is also reported separately. Historical backtest assumptions: next-candle-open entry; conservative stop-first same-candle handling; fees, spread and slippage excluded. Results are not calibrated win probabilities and are not investment advice.");
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}
console.log(lines.join("\n"));

if (report.successfulSymbols === 0) {
  process.exitCode = 1;
}
