import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { rankLiquidAssets, summarizeBenchmark } = require('../backend/kprime-benchmark.js');

const ranked = rankLiquidAssets(
  { BTC: 100, ETH: 90, USDT: 1, USDC: 1, SOL: 80, XRP: 1, BNB: 1 },
  {
    BTC: { p: 100, v: 900 },
    ETH: { p: 100, v: 700 },
    USDT: { p: 1, v: 5000 },
    USDC: { p: 1, v: 4500 },
    SOL: { p: 100, v: 800 },
    XRP: { p: 1, v: 600 },
    BNB: { p: 100, v: 500 }
  },
  5
);
assert.deepEqual(ranked.map(item => item.symbol), ['BTC', 'SOL', 'ETH', 'XRP', 'BNB'],
  'top liquid assets should be volume-ranked, excluding stablecoin bases');

const trades = [
  { outcome: 'win', exitReason: 'target', netR: 2, grossR: 2.2, feeCostR: .1, slippageCostR: .1 },
  { outcome: 'loss', exitReason: 'stop', netR: -1, grossR: -.8, feeCostR: .1, slippageCostR: .1 },
  { outcome: 'breakeven', exitReason: 'time', netR: 0, grossR: .2, feeCostR: .1, slippageCostR: .1 }
];
const report = summarizeBenchmark([
  { symbol: 'BTC', interval: '15m', outOfSample: { trades: trades.slice(0, 2) } },
  { symbol: 'ETH', interval: '15m', outOfSample: { trades: trades.slice(2) } },
  { symbol: 'BTC', interval: '1h', error: 'insufficient_history' }
], rows => ({
  totalTrades: rows.length,
  winRatePct: rows.length ? rows.filter(row => row.outcome === 'win').length / rows.length * 100 : null,
  totalNetR: rows.reduce((sum, row) => sum + row.netR, 0)
}));

assert.equal(report.successfulRuns, 2);
assert.equal(report.failedRuns, 1);
assert.equal(report.combinedOutOfSample.totalTrades, 3);
assert.ok(Math.abs(report.combinedOutOfSample.winRatePct - 100 / 3) < 1e-9);
assert.equal(report.combinedOutOfSample.totalNetR, 1);
assert.equal(report.byInterval['15m'].totalTrades, 3);
assert.equal(report.bySymbol.BTC.totalTrades, 2);

assert.deepEqual(rankLiquidAssets({ BTC: 1 }, { BTC: { p: 100, v: 0 } }, 5), [],
  'missing or zero quote volume must not create fake liquidity rankings');

process.stdout.write('K-PRIME multi-coin benchmark tests passed.\n');
