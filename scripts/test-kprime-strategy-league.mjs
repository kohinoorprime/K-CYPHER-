import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { run } = require('../backend/kprime-strategy-league.js');
const backtestEngine = require('../backend/kprime-backtest.js');

function makeCandles(count = 160) {
  return Array.from({ length: count }, (_, i) => {
    const open = 100 + i;
    const close = open + 1;
    return { time: 1700000000000 + i * 900000, open, high: close + 0.1, low: open - 0.1, close, volume: 1000 };
  });
}
const candles = makeCandles();
const seenTimes = [];
const strategyEngine = {
  evaluate({ candles: window }) {
    seenTimes.push(window[window.length - 1].time);
    return { strategies: [{ id: 'test-trend', name: 'Test Trend', direction: 'LONG', status: 'WATCH LONG' }] };
  }
};
const regimeEngine = { analyze({ candles: window }) {
  return { regime: 'TRENDING UP', direction: 'UP', lastTime: window[window.length - 1].time };
}};

const result = run({
  candles, timeframe: '15m',
  strategyEngine, regimeEngine, backtestEngine,
  holdBars: 2, maxEvaluations: 100
});
assert.equal(result.ready, true);
assert.equal(result.status, 'RESEARCH COMPARISON READY');
assert.ok(result.evaluations <= 100);
assert.equal(seenTimes[0], candles[59].time);
assert.ok(seenTimes.every((time, index) => index === 0 || time > seenTimes[index - 1]));
assert.equal(result.rankings.length, 1);
assert.equal(result.rankings[0].id, 'test-trend');
assert.ok(result.rankings[0].summary.totalTrades >= 30);
assert.ok(result.rankings[0].sampleStatus.includes('FORWARD TEST REQUIRED'));
assert.equal(result.rankings[0].byRegime[0].regime, 'TRENDING UP');
assert.ok(result.rankingBasis.includes('not a composite win-probability') === false);
assert.ok(result.disclaimer.includes('not live trading'));

const short = run({ candles: candles.slice(0, 70), timeframe: '15m', strategyEngine, regimeEngine, backtestEngine, holdBars: 24 });
assert.equal(short.ready, false);
assert.equal(short.status, 'HISTORY TOO SHORT');

process.stdout.write('K-PRIME strategy league tests passed.\n');
