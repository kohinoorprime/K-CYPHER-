import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {createRecord,processRecord,summarize}=require('../backend/kprime-paper.js');
const signal={signalId:'sig-1',symbol:'BTC',interval:'1m',direction:1,signalPrice:100,stopLoss:95,takeProfit:110,score:82,feedMode:'live'};
const pending=createRecord(signal,{now:125000,feeBpsPerSide:0,slippageBpsPerSide:0,maxHoldBars:2});
assert.equal(pending.status,'pending');
assert.equal(pending.entryTime,180000);
const preEntry=processRecord(pending,[{time:120000,open:101,high:102,low:99,close:101}],{now:180000});
assert.equal(preEntry.status,'pending','must not enter before the next candle opens');
const sameBar=processRecord(pending,[{time:180000,open:102,high:111,low:94,close:106}],{now:240000});
assert.equal(sameBar.status,'closed');
assert.equal(sameBar.entryPrice,102,'entry must use the next candle open');
assert.equal(sameBar.exitReason,'stop','stop takes priority when both levels hit');
assert.equal(sameBar.outcome,'loss');
const target=processRecord(pending,[{time:180000,open:102,high:111,low:101,close:109}],{now:240000});
assert.equal(target.exitReason,'target');
assert.equal(target.exitPrice,110);
const timeExit=processRecord(pending,[
 {time:180000,open:102,high:104,low:101,close:103},
 {time:240000,open:103,high:104,low:102,close:103.5}
],{now:300000});
assert.equal(timeExit.exitReason,'time');
assert.equal(timeExit.exitAt,240000);
assert.equal(timeExit.barsHeld,2);
const withCosts=processRecord(createRecord(signal,{now:125000,feeBpsPerSide:10,slippageBpsPerSide:5}),[
 {time:180000,open:102,high:111,low:101,close:109}
],{now:240000});
assert.ok(withCosts.netR<withCosts.grossR);
assert.ok(withCosts.feeCostR>0);
assert.ok(withCosts.slippageCostR>0);
const shortSignal={signalId:'sig-short',symbol:'BTC',interval:'1m',direction:-1,signalPrice:100,stopLoss:105,takeProfit:90};
const short=processRecord(createRecord(shortSignal,{now:125000,feeBpsPerSide:0,slippageBpsPerSide:0,maxHoldBars:4}),[
 {time:180000,open:100,high:101,low:99,close:100},
 {time:240000,open:106,high:108,low:101,close:103}
],{now:360000});
assert.equal(short.exitReason,'stop');
assert.equal(short.exitPrice,106,'gap-through stop should use the worse candle open');
const missing=processRecord(pending,[{time:240000,open:102,high:103,low:101,close:102}],{now:300000});
assert.equal(missing.status,'skipped');
assert.equal(missing.skipReason,'entry_candle_missing');
const favorableGap=createRecord({...signal,signalId:'gap-target'},{now:125000,feeBpsPerSide:0,slippageBpsPerSide:0,maxHoldBars:3});
const favorableGapResult=processRecord(favorableGap,[
 {time:180000,open:100,high:102,low:99,close:101},
 {time:240000,open:112,high:114,low:111,close:113}
],{now:300000});
assert.equal(favorableGapResult.exitReason,'target');
assert.equal(favorableGapResult.exitPrice,112,'favorable target gap should fill at the candle open');
const metrics=summarize([
 target,sameBar,
 {...timeExit,netR:0,outcome:'breakeven',exitAt:360000,grossR:.1,feeCostR:.1,slippageCostR:0},
 pending
]);
assert.equal(metrics.totalTrades,3);
assert.equal(metrics.wins,1);
assert.equal(metrics.losses,1);
assert.equal(metrics.breakeven,1);
assert.ok(Math.abs(metrics.winRatePct-(100/3))<1e-9);
assert.equal(metrics.pending,1);
assert.ok(metrics.maxDrawdownR>=0);
assert.equal(createRecord({...signal,stopLoss:101},{now:0}),null);
assert.equal(createRecord({...signal,interval:'10m'},{now:0}),null);
process.stdout.write('K-PRIME paper tracker unit tests passed.\\n');
