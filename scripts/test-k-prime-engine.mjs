import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Engine = require("../backend/k-prime-engine.js");

function makeTrend(direction, count = 100) {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + direction * i * 0.22 + Math.sin(i * 1.17) * 1.3;
    const open = close - direction * 0.12;
    return {
      open, high: Math.max(open, close) + 0.8,
      low: Math.min(open, close) - 0.8, close,
      volume: i === count - 1 ? 2600 : 1000 + (i % 7) * 30,
      time: 1700000000000 + i * 60000
    };
  });
}

const bullish = Engine.analyze(makeTrend(1));
assert.equal(bullish.ready, true);
assert.equal(bullish.signal, "BUY");
assert.ok(bullish.indicators.ema9 > bullish.indicators.ema21);
assert.ok(bullish.indicators.vwap > 0);
assert.ok(bullish.risk.stopLoss < bullish.risk.entry);
assert.ok(bullish.risk.target1 > bullish.risk.entry);
assert.ok(bullish.reasons.length > 0);

const bearish = Engine.analyze(makeTrend(-1));
assert.equal(bearish.ready, true);
assert.equal(bearish.signal, "SELL");
assert.ok(bearish.indicators.ema9 < bearish.indicators.ema21);
assert.ok(bearish.risk.stopLoss > bearish.risk.entry);
assert.ok(bearish.risk.target1 < bearish.risk.entry);

const insufficient = Engine.analyze(makeTrend(1, 20));
assert.equal(insufficient.ready, false);
assert.equal(insufficient.signal, "HOLD");
assert.equal(insufficient.risk, null);

const noVolume = makeTrend(1).map(c => ({ ...c, volume: 0 }));
const noVolumeResult = Engine.analyze(noVolume);
assert.equal(noVolumeResult.indicators.vwap, null);
assert.ok(noVolumeResult.reasons.some(reason => reason.includes("VWAP is unavailable")));

const flat = Array.from({ length: 60 }, () => ({
  open: 100, high: 101, low: 99, close: 100, volume: 1000
}));
assert.equal(Engine.analyze(flat).signal, "HOLD");

assert.throws(() => Engine.analyze([{ open: 2, high: 1, low: 0, close: 1, volume: 1 }]), /Invalid OHLCV/);

const tested = Engine.backtest(makeTrend(1));
assert.ok(Array.isArray(tested.trades));
assert.ok(Number.isFinite(tested.summary.netR));
assert.ok(Number.isFinite(tested.summary.maxDrawdownR));
assert.ok(tested.summary.assumptions.some(x => x.includes("next candle open")));
assert.ok(tested.trades.every(t => t.entryIndex > t.signalIndex));
console.log("PASS K-PRIME unified EMA/RSI/MACD/VWAP signal engine");
console.log("PASS K-PRIME risk levels, data validation and HOLD safeguards");
console.log("PASS K-PRIME historical backtest no-lookahead and conservative same-candle handling");
