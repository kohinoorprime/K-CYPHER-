import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Adapter = require('../backend/k-prime-paper-adapter.js');
const Paper = require('../backend/kprime-paper.js');
const Risk = require('../backend/kprime-risk.js');

function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}
const storage = memoryStorage();
const analysis = {
  ready: true, signal: 'BUY', confidence: 84,
  risk: { entry: 100, stopLoss: 95, target1: 110, target2: 117.5 }
};
const first = Adapter.queueSignal({
  symbol: 'BTC', interval: '15m', analysis, feedMode: 'live'
}, { paper: Paper, storage, now: 1700000000000, feeBpsPerSide: 0, slippageBpsPerSide: 0 });
assert.equal(first.queued, true);
assert.equal(first.record.direction, 1);
assert.equal(first.record.signalPrice, 100);
assert.equal(first.record.status, 'pending');
const riskAware = Adapter.queueSignal({
  symbol: 'ETH', interval: '15m', analysis,
  riskConfig: { equity: 10000, riskPct: 1, leverage: 1, maxLeverage: 1, maxExposurePct: 100 }
}, { paper: Paper, risk: Risk, storage, now: 1700003000000 });
assert.equal(riskAware.queued, true);
assert.ok(riskAware.record.riskPlan.estimatedRiskAmount > 0);
const riskBlocked = Adapter.queueSignal({
  symbol: 'SOL', interval: '15m', analysis,
  riskConfig: { equity: 0, riskPct: 1 }
}, { paper: Paper, risk: Risk, storage, now: 1700004000000 });
assert.equal(riskBlocked.queued, false);
assert.equal(riskBlocked.reason, 'risk_blocked');
const duplicate = Adapter.queueSignal({
  symbol: 'BTC', interval: '15m', analysis, feedMode: 'live'
}, { paper: Paper, storage, now: 1700000001000 });
assert.equal(duplicate.queued, false);
assert.equal(duplicate.reason, 'duplicate');
assert.deepEqual(
  Adapter.snapshot({ paper: Paper, storage }).records.map(record => record.symbol).sort(),
  ['BTC', 'ETH'],
  'both independent BTC and risk-aware ETH signals must remain in the paper ledger'
);
const hold = Adapter.queueSignal({
  symbol: 'ETH', interval: '15m', analysis: { ...analysis, signal: 'HOLD' }
}, { paper: Paper, storage, now: 1700000002000 });
assert.equal(hold, null);
const noRisk = Adapter.queueSignal({
  symbol: 'ETH', interval: '15m', analysis: { ...analysis, risk: null }
}, { paper: Paper, storage, now: 1700000002000 });
assert.equal(noRisk, null);
const short = Adapter.queueSignal({
  symbol: 'ETH', interval: '15m',
  analysis: { ...analysis, signal: 'SELL', risk: { entry: 100, stopLoss: 95, target1: 90 } }
}, { paper: Paper, storage, now: 1700000002000 });
assert.equal(short, null, 'directionally invalid risk levels must be rejected');
assert.equal(Adapter.queueSignal({
  symbol: 'BTC', interval: '10m', analysis
}, { paper: Paper, storage, now: 1700000003000 }), null);
assert.equal(Adapter.queueSignal({
  symbol: 'BTC', interval: '15m', analysis
}, { paper: Paper, storage, now: 1700002000000 }).queued, true,
'new signal after dedupe window can be recorded');
console.log('PASS K-PRIME engine-to-paper adapter validation and deduplication');
