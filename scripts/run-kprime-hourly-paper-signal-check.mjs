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
      days: 30,
      maxPages: 2,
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
    const backtest = Engine.backtest(history.candles, { holdingPeriod: 24 });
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
      backtest: backtest.summary,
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
  "| Symbol | Data | Signal | Score | Backtest trades | Net R |",
  "|---|---|---:|---:|---:|---:|"
];
for (const item of results) {
  const bt = item.backtest;
  lines.push("| " + item.symbol + " | " + item.status + " | " +
    (item.signal || "—") + " | " +
    (Number.isFinite(item.setupScore) ? item.setupScore : "—") + " | " +
    (bt ? bt.totalTrades : "—") + " | " +
    (bt ? bt.netR : "—") + " |");
}
lines.push("", "Historical backtest assumptions: next-candle-open entry; conservative stop-first same-candle handling; fees, spread and slippage excluded. Results are not calibrated win probabilities and are not investment advice.");
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}
console.log(lines.join("\n"));

if (report.successfulSymbols === 0) {
  process.exitCode = 1;
}
