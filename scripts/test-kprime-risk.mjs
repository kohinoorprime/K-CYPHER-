import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Risk = require('../backend/kprime-risk.js');

const longPlan = Risk.calculatePosition({
  direction: 'BUY',
  entry: 100,
  stopLoss: 95,
  target1: 110,
  equity: 10000,
  riskPct: 1,
  feeBpsPerSide: 10,
  slippageBpsPerSide: 5,
  leverage: 2,
  maxLeverage: 3,
  maxExposurePct: 150,
  quantityStep: 0.001
});
assert.equal(longPlan.ready, true);
assert.equal(longPlan.direction, 'BUY');
assert.ok(longPlan.quantity > 0);
assert.ok(longPlan.estimatedRiskAmount <= longPlan.riskBudget + 1e-8);
assert.ok(longPlan.marginRequired > 0);
assert.ok(longPlan.liquidation);
assert.equal(longPlan.liquidation.mayLiquidateBeforeStop, false);
assert.ok(longPlan.netRewardRiskRatio > 1);

const shortPlan = Risk.calculatePosition({
  direction: 'SELL', entry: 100, stopLoss: 105, target1: 90,
  equity: 5000, riskPct: 1, leverage: 1
});
assert.equal(shortPlan.ready, true);
assert.equal(shortPlan.direction, 'SELL');
assert.equal(shortPlan.liquidation, null);

const invalidSide = Risk.calculatePosition({
  direction: 'BUY', entry: 100, stopLoss: 105, target1: 110, equity: 1000
});
assert.equal(invalidSide.ready, false);
assert.match(invalidSide.errors.join(' '), /stop must be below entry/);

const capped = Risk.calculatePosition({
  direction: 'BUY', entry: 100, stopLoss: 95, target1: 110,
  equity: 10000, riskPct: 5, maxExposurePct: 5, maxLeverage: 3, leverage: 1
});
assert.equal(capped.ready, true);
assert.equal(capped.limitedByExposure, true);
assert.ok(capped.notional <= 500 + 1e-8);

const portfolio = Risk.evaluatePortfolio({
  equity: 1000,
  maxPortfolioRiskPct: 0.5,
  maxTotalExposurePct: 100,
  maxSingleAssetExposurePct: 50,
  positions: [
    { symbol: 'BTC', direction: 'LONG', quantity: 1, entry: 100, currentPrice: 100, stopLoss: 95 },
    { symbol: 'ETH', direction: 'BUY', quantity: 1, entry: 50, currentPrice: 50, stopLoss: 48 }
  ],
  correlations: [{ symbolA: 'BTC', symbolB: 'ETH', correlation: 0.85 }]
});
assert.equal(portfolio.ready, true);
assert.equal(portfolio.blocked, true);
assert.ok(portfolio.totalOpenRiskPct > 0.5);
assert.match(portfolio.warnings.join(' '), /correlated same-direction exposure/);

const missingStop = Risk.evaluatePortfolio({
  equity: 10000,
  positions: [{ symbol: 'SOL', direction: 'LONG', quantity: 2, entry: 100, currentPrice: 101 }]
});
assert.equal(missingStop.blocked, true);
assert.equal(missingStop.riskKnown, false);
assert.match(missingStop.errors.join(' '), /stop-loss is missing/);

const guarded = Risk.evaluateGuards({
  currentEquity: 9200,
  dayStartEquity: 10000,
  peakEquity: 11000,
  maxDailyLossPct: 5,
  maxDrawdownPct: 10,
  consecutiveLosses: 3,
  maxConsecutiveLosses: 3
});
assert.equal(guarded.ready, true);
assert.equal(guarded.blocked, true);
assert.ok(guarded.reasons.length >= 3);

const unavailable = Risk.evaluateGuards({ currentEquity: 1000 });
assert.equal(unavailable.ready, false);
assert.equal(unavailable.blocked, true);

process.stdout.write('K-PRIME risk sizing, portfolio limits and account guard tests passed.\\n');
