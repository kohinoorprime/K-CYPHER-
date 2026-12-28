import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Flow = require('../backend/kprime-volume-orderflow.js');

const step = 15 * 60 * 1000;
const candles = Array.from({length:12},(_,index)=>{
  const open=100+index;
  const close=open+0.5;
  const high=close+0.8;
  const low=open-0.7;
  const volume=10+index;
  return {
    time:1700000000000+index*step,open,high,low,close,volume,
    takerBuyBaseVolume:volume*0.6,takerBuyQuoteVolume:volume*0.6*close
  };
});

const profile = Flow.analyzeVolumeProfile({candles,bins:24});
assert.equal(profile.ready,true);
assert.equal(profile.status,'ESTIMATED PROFILE READY');
assert.equal(profile.binCount,24);
assert.ok(profile.poc.price>=profile.valueArea.low);
assert.ok(profile.poc.price<=profile.valueArea.high);
assert.ok(profile.valueArea.coveredPercent>=70);
assert.match(profile.methodLabel,/Estimated/);

const cvd = Flow.analyzeCvd({candles});
assert.equal(cvd.ready,true);
assert.equal(cvd.coveragePct,100);
assert.ok(cvd.cumulativeDelta>0);
assert.ok(cvd.windowDelta>0);
assert.ok(cvd.latestDelta>0);

const missingCvd = Flow.analyzeCvd({candles:candles.map(({takerBuyBaseVolume,...rest})=>rest)});
assert.equal(missingCvd.ready,false);
assert.equal(missingCvd.status,'CVD UNAVAILABLE');
assert.match(missingCvd.reason,/not used as a substitute/);

const footprint = Flow.analyzeFootprint({trades:[
  {a:1,p:'101.25',q:'2',T:1700000000000,m:false},
  {a:2,p:'101.25',q:'1',T:1700000000001,m:true},
  {a:3,p:'101.50',q:'3',T:1700000000002,m:false},
  {a:4,p:'100.75',q:'4',T:1700000000003,m:true},
  {a:5,p:'invalid',q:'1',T:1700000000004,m:false}
]});
assert.equal(footprint.ready,true);
assert.equal(footprint.tradeCount,4);
assert.equal(footprint.rejectedCount,1);
assert.equal(footprint.aggressiveBuyVolume,5);
assert.equal(footprint.aggressiveSellVolume,5);
const level = footprint.levels.find(row=>row.price===101.25);
assert.equal(level.buyVolume,2);
assert.equal(level.sellVolume,1);
assert.equal(level.delta,1);

const orderBook = Flow.analyzeOrderBook({
  bids:[['100', '3'],['99.5','2']],
  asks:[['101','1'],['101.5','2']]
});
assert.equal(orderBook.ready,true);
assert.ok(orderBook.imbalancePct>50);
assert.ok(orderBook.spreadBps>0);
assert.equal(Flow.analyzeOrderBook({bids:[],asks:[]}).ready,false);
assert.equal(Flow.analyzeOrderBook({bids:[['101','2']],asks:[['100','2']]}).status,'ORDER BOOK INVALID');

const derivatives = Flow.analyzeDerivatives({
  candles,
  premiumIndex:{lastFundingRate:'0.0002',markPrice:'120',indexPrice:'119.8',nextFundingTime:1700003600000},
  openInterest:{openInterest:'500'},
  openInterestHistory:[
    {sumOpenInterest:'480',sumOpenInterestValue:'57600',timestamp:1700000000000},
    {sumOpenInterest:'500',sumOpenInterestValue:'60000',timestamp:1700000900000}
  ]
});
assert.equal(derivatives.ready,true);
assert.equal(derivatives.fundingRatePct,0.02);
assert.equal(derivatives.fundingBias,'POSITIVE · longs pay shorts');
assert.equal(derivatives.openInterestUsd,60000);
assert.ok(derivatives.oiChangePct>0);
assert.equal(derivatives.positioningContext,'PRICE_UP_OI_UP');
assert.match(derivatives.disclaimer,/not the whole crypto market/);

assert.throws(()=>Flow.normalizeCandles([{open:10,high:9,low:8,close:9,volume:1}]),RangeError);
const partial = Flow.analyze({candles,trades:[],orderBook:{},premiumIndex:null,openInterest:null,openInterestHistory:[]});
assert.equal(partial.volumeProfile.ready,true);
assert.equal(partial.cvd.ready,true);
assert.equal(partial.footprint.ready,false);
assert.equal(partial.orderBook.ready,false);
assert.equal(partial.derivatives.ready,false);

process.stdout.write('K-PRIME Volume Profile, CVD, Footprint and derivatives context tests passed.\\n');
