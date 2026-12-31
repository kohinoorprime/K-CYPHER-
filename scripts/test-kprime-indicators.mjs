import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalizeCandles, calculate } = require('../backend/kprime-indicators.js');

function makeCandles(count = 260) {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + i * 0.22 + Math.sin(i / 4) * 1.8;
    const open = i === 0 ? close - 0.2 : 100 + (i - 1) * 0.22 + Math.sin((i - 1) / 4) * 1.8;
    return {
      time: 1700000000 + i * 900,
      open,
      high: Math.max(open, close) + 0.8,
      low: Math.min(open, close) - 0.8,
      close,
      volume: 1000 + (i % 17) * 25
    };
  });
}

const candles = makeCandles();
const result = calculate(candles);
assert.equal(result.ready, true);
assert.equal(result.candleCount, 260);
assert.ok(result.series.ema["9"].length === candles.length);
assert.ok(result.series.sma["200"].length === candles.length);
assert.ok(Number.isFinite(result.latest.ema9));
assert.ok(Number.isFinite(result.latest.ema21));
assert.ok(Number.isFinite(result.latest.ema200));
assert.ok(result.latest.rsi >= 0 && result.latest.rsi <= 100);
assert.ok(Number.isFinite(result.latest.macdHistogram));
assert.ok(result.latest.atr > 0);
assert.ok(result.latest.adx >= 0 && result.latest.adx <= 100);
assert.ok(result.latest.stochRsiK >= 0 && result.latest.stochRsiK <= 100);
assert.ok(result.latest.williamsR >= -100 && result.latest.williamsR <= 0);
assert.ok(Number.isFinite(result.latest.vwap));
assert.ok(Number.isFinite(result.latest.supertrend));
assert.ok(Number.isFinite(result.latest.ichimokuSpanB));
assert.ok(Number.isFinite(result.latest.cmf));
assert.equal(result.series.ichimoku.chikou[259], candles[259].close,
  "Chikou values remain aligned to their own candle; chart offset is presentation-only");

function assertSeriesLengths(value) {
  if (Array.isArray(value)) {
    assert.equal(value.length, candles.length);
  } else if (value && typeof value === 'object') {
    for (const nested of Object.values(value)) assertSeriesLengths(nested);
  }
}
for (const values of Object.values(result.series)) assertSeriesLengths(values);

const partial = calculate(candles.slice(0, 120));
assert.equal(partial.latest.ema200, null, "insufficient EMA history must remain null");
assert.equal(partial.series.ema["9"][80], result.series.ema["9"][80],
  "future candles must not alter earlier EMA values");

const noVolume = calculate(candles.map(c => ({ ...c, volume: 0 })));
assert.equal(noVolume.latest.vwap, null);
assert.equal(noVolume.latest.cmf, null);

const flat = makeCandles(220).map((c, i) => ({
  ...c, open: 100, high: 101, low: 99, close: 100, volume: 0
}));
const flatResult = calculate(flat);
assert.equal(flatResult.latest.rsi, 50);
assert.equal(flatResult.latest.macdHistogram, 0);
assert.equal(flatResult.latest.bollingerUpper, 100);
assert.equal(flatResult.latest.bollingerLower, 100);

assert.throws(() => normalizeCandles(null), TypeError);
assert.throws(() => calculate([{ open: 10, high: 9, low: 8, close: 9, volume: 1 }]), RangeError);
assert.throws(() => calculate(candles, { ema: [0] }), RangeError);

process.stdout.write("K-PRIME unified indicator tests passed.\n");

function makeParityCandles(count = 100) {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + i * 0.22 + Math.sin(i / 4) * 1.8;
    const open = i === 0 ? close - 0.2
      : 100 + (i - 1) * 0.22 + Math.sin((i - 1) / 4) * 1.8;
    return {
      open,
      high: Math.max(open, close) + 0.8,
      low: Math.min(open, close) - 0.8,
      close,
      volume: 1000 + (i % 17) * 25
    };
  });
}

const parity = calculate(makeParityCandles());
assert.equal(parity.ready, true);
assert.ok(Math.abs(parity.latest.ema9 - 119.82656704676221) < 1e-9);
assert.ok(Math.abs(parity.latest.ema21 - 118.94097066607983) < 1e-9);
assert.ok(Math.abs(parity.latest.rsi - 83.83502764328748) < 1e-9);
assert.ok(Math.abs(parity.latest.macd - 1.1196509352039499) < 1e-9);
assert.ok(Math.abs(parity.latest.macdSignal - 1.1945221717628893) < 1e-9);
assert.ok(Math.abs(parity.latest.macdHistogram - (-0.07487123655893946)) < 1e-9);
assert.ok(Math.abs(parity.latest.vwap - 110.90341738125825) < 1e-9);
const parityNoVolume = calculate(makeParityCandles().map(c => ({ ...c, volume: 0 })));
assert.equal(parityNoVolume.latest.vwap, null,
  "zero-volume VWAP must be unavailable on both platforms");
