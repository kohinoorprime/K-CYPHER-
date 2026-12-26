import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { simulateTrade, summarizeTrades } = require('../backend/kprime-backtest.js');

const sameBarTarget = simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 111, low: 99, close: 108 },
    { open: 108, high: 109, low: 98, close: 100 }
  ],
  entryIndex: 1,
  direction: 1,
  entryPrice: 100,
  stopLoss: 95,
  takeProfit: 110,
  maxHoldBars: 1,
  feeBpsPerSide: 0,
  slippageBpsPerSide: 0
});
assert.equal(sameBarTarget.exitReason, 'target', 'entry candle must be checked for target hits');
assert.equal(sameBarTarget.exitIndex, 1);

const ambiguousBar = simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 111, low: 94, close: 105 },
    { open: 105, high: 106, low: 99, close: 100 }
  ],
  entryIndex: 1,
  direction: 1,
  entryPrice: 100,
  stopLoss: 95,
  takeProfit: 110,
  maxHoldBars: 2,
  feeBpsPerSide: 0,
  slippageBpsPerSide: 0
});
assert.equal(ambiguousBar.exitReason, 'stop', 'same-candle stop/target must resolve conservatively');
assert.equal(ambiguousBar.outcome, 'loss');

const timedOut = simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 101, low: 99, close: 100.2 },
    { open: 100.2, high: 102, low: 99, close: 101 }
  ],
  entryIndex: 1,
  direction: 1,
  entryPrice: 100,
  stopLoss: 95,
  takeProfit: 110,
  maxHoldBars: 2,
  feeBpsPerSide: 0,
  slippageBpsPerSide: 0
});
assert.equal(timedOut.exitReason, 'time');
assert.equal(timedOut.exitIndex, 2);
assert.equal(timedOut.exitPrice, 101);
assert.equal(timedOut.outcome, 'win');

const costedTarget = simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 110, low: 99, close: 109 }
  ],
  entryIndex: 1,
  direction: 1,
  entryPrice: 100,
  stopLoss: 95,
  takeProfit: 110,
  maxHoldBars: 1,
  feeBpsPerSide: 10,
  slippageBpsPerSide: 5
});
assert.ok(costedTarget.netR < costedTarget.grossR, 'fees and slippage must reduce net R');
assert.ok(costedTarget.feeCostR > 0);
assert.ok(costedTarget.slippageCostR > 0);

const shortTarget = simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 101, low: 89, close: 91 }
  ],
  entryIndex: 1,
  direction: -1,
  entryPrice: 100,
  stopLoss: 105,
  takeProfit: 90,
  maxHoldBars: 1,
  feeBpsPerSide: 10,
  slippageBpsPerSide: 5
});
assert.equal(shortTarget.exitReason, 'target');
assert.ok(shortTarget.netR < shortTarget.grossR);

const gapStop = simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 102, low: 99, close: 101 },
    { open: 92, high: 96, low: 90, close: 94 }
  ],
  entryIndex: 1,
  direction: 1,
  entryPrice: 100,
  stopLoss: 95,
  takeProfit: 110,
  maxHoldBars: 2,
  feeBpsPerSide: 0,
  slippageBpsPerSide: 0
});
assert.equal(gapStop.exitReason, 'stop');
assert.equal(gapStop.exitPrice, 92, 'gap-through stop must use the worse candle open');

const gapTarget = simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 102, low: 99, close: 101 },
    { open: 112, high: 114, low: 111, close: 113 }
  ],
  entryIndex: 1,
  direction: 1,
  entryPrice: 100,
  stopLoss: 95,
  takeProfit: 110,
  maxHoldBars: 2,
  feeBpsPerSide: 0,
  slippageBpsPerSide: 0
});
assert.equal(gapTarget.exitReason, 'target');
assert.equal(gapTarget.exitPrice, 112, 'favorable target gap should fill at the candle open');

const metrics = summarizeTrades([
  { outcome: 'win', exitReason: 'target', netR: 2, grossR: 2.2, feeCostR: 0.1, slippageCostR: 0.1 },
  { outcome: 'loss', exitReason: 'stop', netR: -1, grossR: -0.8, feeCostR: 0.1, slippageCostR: 0.1 },
  { outcome: 'breakeven', exitReason: 'time', netR: 0, grossR: 0.2, feeCostR: 0.1, slippageCostR: 0.1 },
  { outcome: 'win', exitReason: 'time', netR: 1, grossR: 1.2, feeCostR: 0.1, slippageCostR: 0.1 }
]);
assert.equal(metrics.totalTrades, 4);
assert.equal(metrics.wins, 2);
assert.equal(metrics.losses, 1);
assert.equal(metrics.breakeven, 1);
assert.equal(metrics.timeExits, 2);
assert.equal(metrics.winRatePct, 50, 'breakeven trades must remain in the denominator');
assert.equal(metrics.profitFactor, 3);
assert.equal(metrics.expectancyR, 0.5);
assert.equal(metrics.maxDrawdownR, 1);
assert.equal(metrics.totalNetR, 2);

assert.equal(simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 101, low: 99, close: 100 }
  ],
  entryIndex: 1, direction: 1, entryPrice: 100,
  stopLoss: 95, takeProfit: 110, maxHoldBars: 2
}), null, 'incomplete future horizon must not be counted');
assert.equal(simulateTrade({
  candles: [
    { open: 99, high: 101, low: 98, close: 100 },
    { open: 100, high: 101, low: 99, close: 100 }
  ],
  entryIndex: 1, direction: 1, entryPrice: 100,
  stopLoss: 105, takeProfit: 110
}), null, 'invalid long stop must be rejected');

process.stdout.write('K-PRIME backtest unit tests passed.\\n');
