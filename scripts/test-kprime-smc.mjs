import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { analyze } = require('../backend/kprime-smc.js');

function candle(time,open,high,low,close) {
  return {time:1700000000000+time*900000,open,high,low,close,volume:1000};
}
const candles = [
  candle(0,100,101,99,100.5),
  candle(1,100.5,103,100.3,102.5),
  candle(2,103.5,105,103,104),
  candle(3,104,105,103.5,104.5),
  candle(4,104.5,105,103.8,104),
  candle(5,104,105,103.7,104.3),
  candle(6,104.3,104.5,103.4,103.8),
  candle(7,104,104.2,102.8,103.2),
  candle(8,103.2,105,103,104.8),
  candle(9,104.8,107,104.6,106.5),
  candle(10,106.5,108,106,107.5)
];
const structure = {
  timeframe:'15m',atr:1,
  pivots:{
    highs:[{type:'HIGH',index:4,confirmIndex:7,price:105}],
    lows:[{type:'LOW',index:7,confirmIndex:10,price:102.8}]
  },
  breaks:[{type:'BOS',direction:'BULLISH',index:9,time:candles[9].time,level:105}],
  sweeps:[{type:'SSL_SWEEP',direction:'BULLISH_REJECTION',index:8,level:102.8}],
  equalHighs:[{type:'BSL',price:105,firstIndex:2,secondIndex:4,confirmedAt:7}],
  equalLows:[{type:'SSL',price:102.8,firstIndex:5,secondIndex:7,confirmedAt:10}],
  latestSwing:{
    high:{type:'HIGH',index:4,confirmIndex:7,price:105},
    low:{type:'LOW',index:7,confirmIndex:10,price:102.8}
  }
};
const result = analyze({candles,structure,timeframe:'15m',atr:1});
assert.equal(result.ready,true);
assert.ok(result.fvg.some(zone=>zone.type==='BULLISH_FVG'));
assert.ok(result.orderBlocks.some(zone=>zone.direction==='BULLISH'));
assert.ok(result.mitigationBlocks.length>0 || result.orderBlocks.some(zone=>zone.status==='ACTIVE'));
assert.ok(result.liquidity.bsl.some(level=>level.type==='BSL'));
assert.ok(result.liquidity.ssl.some(level=>level.type==='SSL'));
assert.ok(result.inducements.some(item=>item.type==='INDUCEMENT_CANDIDATE'));
assert.ok(result.dealingRange);
assert.ok(['PREMIUM','DISCOUNT','EQUILIBRIUM'].includes(result.dealingRange.location));

const inverseCandles = [
  candle(0,100,101,99,100.5),
  candle(1,100.5,103,100.3,102.5),
  candle(2,103.5,105,103,104),
  candle(3,104,104.5,100,100.5),
  candle(4,100.5,101,99,100),
  candle(5,100,100.8,99.5,100.2),
  candle(6,100.2,100.9,99.7,100.1),
  candle(7,100.1,100.7,99.6,100),
  candle(8,100,100.6,99.4,99.9),
  candle(9,99.9,100.5,99.3,100)
];
const inverse = analyze({candles:inverseCandles,structure:{pivots:{highs:[],lows:[]},breaks:[],sweeps:[]},atr:0.1});
assert.ok(inverse.inverseFvg.some(zone=>zone.type==='INVERSE_FVG'),
  'expected IFVG; observed zones: ' + JSON.stringify(inverse.fvg.map(zone=>({type:zone.type,low:zone.low,high:zone.high,status:zone.status,createdAtIndex:zone.createdAtIndex,invalidatedAtIndex:zone.invalidatedAtIndex}))));

const longHistory = Array.from({length:300},(_,index)=>
  candle(index,100,100.5,99.5,100));
const bounded = analyze({
  candles:longHistory,structure:{pivots:{highs:[],lows:[]},breaks:[],sweeps:[]},
  atr:0.1,fvgScanBars:30
});
assert.equal(bounded.scanWindow.fvgCandles,30,
  'SMC FVG calculations must respect the configurable bounded history window');

assert.equal(analyze({candles:candles.slice(0,5)}).status,'DATA INSUFFICIENT');
assert.throws(()=>analyze({candles:[{open:10,high:9,low:8,close:9,volume:1}]}),RangeError);
process.stdout.write('K-PRIME SMC tests passed.\n');
