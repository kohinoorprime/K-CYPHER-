import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { analyze } = require('../backend/kprime-market-structure.js');

const closes = [
  100,103,106,109,110,108,105,102,100,102,104,106,108,109,113,114,112,
  110,108,106,104,102,100,102,104,106,108,110,112,114,116,115,113,111,
  109,107,105,103,101,99,101,103,105,107,109,111,113,115,117,116,114,112
];
const candles = closes.map((close,index) => {
  const open = index ? closes[index-1] : close;
  return { time:1700000000000+index*900000, open, high:Math.max(open,close)+0.4,
    low:Math.min(open,close)-0.4, close, volume:1000 };
});
const result = analyze({ candles, timeframe:'15m', leftBars:2, rightBars:2 });
assert.equal(result.ready,true);
assert.ok(result.pivots.highs.length>0);
assert.ok(result.pivots.lows.length>0);
assert.ok(result.breaks.some(event=>event.direction==='BULLISH'));
assert.ok(result.fibonacci && result.fibonacci.levels['0.5']>0);
assert.ok(result.supportResistance.length>0);
assert.ok(result.priceAction && Number.isFinite(result.priceAction.rangeHigh));
assert.ok(Number.isFinite(result.priceAction.rangeLow));
assert.ok(Number.isFinite(result.priceAction.directionalEfficiency));
assert.ok(result.trendlines && Object.prototype.hasOwnProperty.call(result.trendlines,'resistance'));
assert.ok(result.priceAction.rangeHigh>=result.priceAction.rangeLow);
for (const pivot of [...result.pivots.highs,...result.pivots.lows]) {
  assert.equal(pivot.confirmIndex,pivot.index+2);
  assert.ok(pivot.confirmIndex<candles.length);
}
for (const event of result.breaks) {
  assert.ok(event.index>event.pivotConfirmIndex,
    'a break must occur after the swing pivot became confirmed');
}
for (const event of result.sweeps) {
  assert.ok(event.index>event.pivotConfirmIndex,
    'a liquidity sweep must refer to a previously confirmed pivot');
}

const cut = 35;
const prefix = analyze({ candles:candles.slice(0,cut), timeframe:'15m', leftBars:2, rightBars:2 });
const fullVisibleBreaks = result.breaks.filter(event=>event.index<cut);
assert.deepEqual(
  fullVisibleBreaks.map(x=>[x.type,x.direction,x.index,x.level,x.pivotConfirmIndex]),
  prefix.breaks.map(x=>[x.type,x.direction,x.index,x.level,x.pivotConfirmIndex]),
  'future candles must not rewrite prior structure breaks'
);
const fullConfirmed = [...result.pivots.highs,...result.pivots.lows]
  .filter(pivot=>pivot.confirmIndex<cut)
  .map(pivot=>[pivot.type,pivot.index,pivot.confirmIndex,pivot.label]).sort((a,b)=>a[1]-b[1]);
const prefixConfirmed = [...prefix.pivots.highs,...prefix.pivots.lows]
  .map(pivot=>[pivot.type,pivot.index,pivot.confirmIndex,pivot.label]).sort((a,b)=>a[1]-b[1]);
assert.deepEqual(fullConfirmed,prefixConfirmed,
  'later candles must not repaint already-confirmed pivots');

assert.equal(analyze({candles:candles.slice(0,5),leftBars:3,rightBars:3}).status,'DATA INSUFFICIENT');
assert.throws(()=>analyze({candles:[{open:10,high:9,low:8,close:9,volume:1}]}),RangeError);

process.stdout.write('K-PRIME confirmed market structure tests passed.\n');
