/* K-PRIME Volume Profile, CVD, Footprint and derivatives context.
 * OHLCV volume profile is explicitly estimated from each candle's typical price.
 * CVD uses exchange-provided taker-buy volume when available; it never guesses from candle colour.
 * Footprint uses a bounded recent sample of actual exchange aggregate trades.
 * Order-book and derivatives readings are snapshots/context, not trade instructions.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeVolumeOrderflow = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const finite = Number.isFinite;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const asNumber = value => {
    if (value == null || value === "") return null;
    const parsed = Number(value);
    return finite(parsed) ? parsed : null;
  };

  function normalizeCandles(input) {
    if (!Array.isArray(input)) throw new TypeError("Candles must be an array");
    return input.map((raw, index) => {
      if (!raw || typeof raw !== "object") throw new TypeError("Invalid candle at index " + index);
      const candle = {
        time: asNumber(raw.time ?? raw.timestamp),
        open: asNumber(raw.open ?? raw.o),
        high: asNumber(raw.high ?? raw.h),
        low: asNumber(raw.low ?? raw.l),
        close: asNumber(raw.close ?? raw.c),
        volume: asNumber(raw.volume ?? raw.v),
        takerBuyBaseVolume: asNumber(raw.takerBuyBaseVolume),
        takerBuyQuoteVolume: asNumber(raw.takerBuyQuoteVolume)
      };
      if (![candle.open,candle.high,candle.low,candle.close,candle.volume].every(finite) ||
          candle.open <= 0 || candle.high <= 0 || candle.low <= 0 || candle.close <= 0 ||
          candle.volume < 0 || candle.high < Math.max(candle.open,candle.close) ||
          candle.low > Math.min(candle.open,candle.close) || candle.high < candle.low) {
        throw new RangeError("Invalid OHLCV values at candle " + index);
      }
      if (candle.takerBuyBaseVolume != null &&
          (candle.takerBuyBaseVolume < 0 || candle.takerBuyBaseVolume > candle.volume + Math.max(1e-12,candle.volume*1e-9))) {
        candle.takerBuyBaseVolume = null;
      }
      if (candle.takerBuyQuoteVolume != null && candle.takerBuyQuoteVolume < 0) {
        candle.takerBuyQuoteVolume = null;
      }
      return candle;
    });
  }

  function analyzeVolumeProfile(input = {}) {
    const candles = normalizeCandles(input.candles || []);
    if (candles.length < 3) {
      return {ready:false,status:"DATA INSUFFICIENT",bins:[],reason:"At least 3 closed candles are required for an estimated volume profile."};
    }
    const binCount = Number.isInteger(input.bins) ? clamp(input.bins,12,80) : 36;
    const valueAreaFraction = finite(input.valueAreaFraction) ? clamp(input.valueAreaFraction,0.5,0.9) : 0.7;
    const low = Math.min(...candles.map(c => c.low));
    const high = Math.max(...candles.map(c => c.high));
    const totalVolume = candles.reduce((sum,c) => sum + c.volume,0);
    if (!(high > low) || !(totalVolume > 0)) {
      return {ready:false,status:"VOLUME PROFILE UNAVAILABLE",bins:[],reason:"Price range or candle volume is insufficient."};
    }
    const binSize = (high-low)/binCount;
    const bins = Array.from({length:binCount},(_,index)=>({
      index,low:low+index*binSize,high:low+(index+1)*binSize,volume:0,candleCount:0
    }));
    candles.forEach(candle => {
      const typicalPrice = (candle.high+candle.low+candle.close)/3;
      const index = clamp(Math.floor((typicalPrice-low)/binSize),0,binCount-1);
      bins[index].volume += candle.volume;
      bins[index].candleCount += 1;
    });
    const pocIndex = bins.reduce((best,bin,index)=>bin.volume>bins[best].volume?index:best,0);
    let left = pocIndex, right = pocIndex, covered = bins[pocIndex].volume;
    const target = totalVolume*valueAreaFraction;
    while (covered < target && (left>0 || right<binCount-1)) {
      const leftVolume = left>0 ? bins[left-1].volume : -1;
      const rightVolume = right<binCount-1 ? bins[right+1].volume : -1;
      if (rightVolume > leftVolume) { right += 1; covered += bins[right].volume; }
      else if (left>0) { left -= 1; covered += bins[left].volume; }
      else { right += 1; covered += bins[right].volume; }
    }
    const sorted = bins.slice().sort((a,b)=>b.volume-a.volume);
    const nonZero = sorted.filter(bin=>bin.volume>0);
    const totalPercent = volume => volume/totalVolume*100;
    return {
      ready:true,status:"ESTIMATED PROFILE READY",method:"OHLCV_TYPICAL_PRICE_ESTIMATE",
      methodLabel:"Estimated from each candle's typical price (H+L+C)/3; not tick-level traded volume.",
      candleCount:candles.length,binCount,valueAreaPercent:valueAreaFraction*100,
      totalVolume,poc:{price:(bins[pocIndex].low+bins[pocIndex].high)/2,volume:bins[pocIndex].volume},
      valueArea:{low:bins[left].low,high:bins[right].high,coveredVolume:covered,coveredPercent:totalPercent(covered)},
      highVolumeNodes:nonZero.slice(0,5).map(bin=>({low:bin.low,high:bin.high,volume:bin.volume,percent:totalPercent(bin.volume)})),
      bins
    };
  }

  function analyzeCvd(input = {}) {
    const candles = normalizeCandles(input.candles || []);
    if (!candles.length) return {ready:false,status:"CVD UNAVAILABLE",reason:"No closed candles were supplied."};
    const covered = candles.filter(c=>c.takerBuyBaseVolume != null);
    const coveragePct = covered.length/candles.length*100;
    if (covered.length !== candles.length) {
      return {
        ready:false,status:"CVD UNAVAILABLE",coveragePct,
        reason:"Exchange taker-buy volume is missing on one or more candles; candle colour is not used as a substitute."
      };
    }
    let cumulativeDelta = 0;
    const rows = candles.map(candle=>{
      const buy = candle.takerBuyBaseVolume;
      const sell = Math.max(0,candle.volume-buy);
      const delta = buy-sell;
      cumulativeDelta += delta;
      return {time:candle.time,buyVolume:buy,sellVolume:sell,delta,cumulativeDelta,volume:candle.volume};
    });
    const latest = rows[rows.length-1];
    const windowRows = rows.slice(-Math.min(6,rows.length));
    const recentDelta = windowRows.reduce((sum,row)=>sum+row.delta,0);
    const recentVolume = windowRows.reduce((sum,row)=>sum+row.volume,0);
    const totalVolume = rows.reduce((sum,row)=>sum+row.volume,0);
    return {
      ready:true,status:"CVD READY",provider:"Binance spot kline taker-buy volume",
      candleCount:candles.length,coveragePct:100,latestDelta:latest.delta,
      cumulativeDelta,windowDelta:recentDelta,windowDeltaPct:recentVolume>0?recentDelta/recentVolume*100:null,
      totalBuyVolume:rows.reduce((sum,row)=>sum+row.buyVolume,0),
      totalSellVolume:rows.reduce((sum,row)=>sum+row.sellVolume,0),
      latest,rows:rows.slice(-120),
      disclaimer:"CVD is cumulative taker-buy minus taker-sell base volume over the loaded candle window. It is exchange-specific."
    };
  }

  function analyzeFootprint(input = {}) {
    const source = Array.isArray(input.trades) ? input.trades : [];
    const byPrice = new Map();
    let accepted = 0, rejected = 0, firstTime = null, lastTime = null;
    let aggressiveBuy = 0, aggressiveSell = 0;
    source.forEach(trade=>{
      const price = asNumber(trade && (trade.p ?? trade.price));
      const quantity = asNumber(trade && (trade.q ?? trade.qty ?? trade.quantity));
      const time = asNumber(trade && (trade.T ?? trade.time));
      const buyerIsMaker = trade && (typeof trade.m === "boolean" ? trade.m :
        typeof trade.isBuyerMaker === "boolean" ? trade.isBuyerMaker : null);
      if (!(price>0) || !(quantity>0) || typeof buyerIsMaker !== "boolean") { rejected += 1; return; }
      const key = String(price);
      if (!byPrice.has(key)) byPrice.set(key,{price,buyVolume:0,sellVolume:0,tradeCount:0});
      const level = byPrice.get(key);
      if (buyerIsMaker) { level.sellVolume += quantity; aggressiveSell += quantity; }
      else { level.buyVolume += quantity; aggressiveBuy += quantity; }
      level.tradeCount += 1;
      accepted += 1;
      if (time != null) {
        firstTime = firstTime == null ? time : Math.min(firstTime,time);
        lastTime = lastTime == null ? time : Math.max(lastTime,time);
      }
    });
    if (!accepted) {
      return {ready:false,status:"FOOTPRINT UNAVAILABLE",tradeCount:0,rejectedCount:rejected,levels:[],
        reason:"No valid aggregate trades with price, quantity and buyer-maker side were returned."};
    }
    const levels = [...byPrice.values()].map(level=>({
      ...level,delta:level.buyVolume-level.sellVolume,
      totalVolume:level.buyVolume+level.sellVolume,
      imbalancePct:(level.buyVolume+level.sellVolume)>0?level.buyVolume/(level.buyVolume+level.sellVolume)*100:null
    })).sort((a,b)=>b.price-a.price);
    return {
      ready:true,status:"RECENT TRADE FOOTPRINT",provider:"Binance spot aggregate trades",
      tradeCount:accepted,rejectedCount:rejected,aggressiveBuyVolume:aggressiveBuy,
      aggressiveSellVolume:aggressiveSell,delta:aggressiveBuy-aggressiveSell,
      startTime:firstTime,endTime:lastTime,levels:levels.slice(0,32),
      disclaimer:"Recent sample only (up to the requested aggregate-trade limit); not a full historical candle footprint or a consolidated multi-exchange tape."
    };
  }

  function analyzeOrderBook(input = {}) {
    const bids = Array.isArray(input.bids) ? input.bids : [];
    const asks = Array.isArray(input.asks) ? input.asks : [];
    const normalize = rows=>rows.map(row=>{
      const price=asNumber(row && row[0]),quantity=asNumber(row && row[1]);
      return price>0 && quantity>0 ? {price,quantity,notional:price*quantity} : null;
    }).filter(Boolean);
    const bidRows=normalize(bids),askRows=normalize(asks);
    if (!bidRows.length || !askRows.length) {
      return {ready:false,status:"ORDER BOOK UNAVAILABLE",reason:"A valid bid and ask snapshot is required."};
    }
    const bestBid=Math.max(...bidRows.map(row=>row.price));
    const bestAsk=Math.min(...askRows.map(row=>row.price));
    if (!(bestAsk>bestBid)) {
      return {ready:false,status:"ORDER BOOK INVALID",reason:"Best ask must be above best bid for a valid spread."};
    }
    const bidNotional=bidRows.reduce((sum,row)=>sum+row.notional,0);
    const askNotional=askRows.reduce((sum,row)=>sum+row.notional,0);
    const total=bidNotional+askNotional;
    return {
      ready:true,status:"ORDER BOOK SNAPSHOT",provider:"Binance spot depth snapshot",
      bidLevels:bidRows.length,askLevels:askRows.length,bidNotional,askNotional,
      imbalancePct:total>0?bidNotional/total*100:null,
      spread:bestAsk-bestBid,spreadBps:(bestAsk-bestBid)/((bestAsk+bestBid)/2)*10000,
      bestBid,bestAsk,depthLevels:Math.min(bidRows.length,askRows.length),
      disclaimer:"Displayed depth is a point-in-time snapshot; cancellations, hidden liquidity and queue priority are not captured."
    };
  }

  function analyzeDerivatives(input = {}) {
    const premium=input.premiumIndex && typeof input.premiumIndex==="object"?input.premiumIndex:null;
    const oi=input.openInterest && typeof input.openInterest==="object"?input.openInterest:null;
    const history=Array.isArray(input.openInterestHistory)?input.openInterestHistory:[];
    const fundingRate=premium?asNumber(premium.lastFundingRate):null;
    const markPrice=premium?asNumber(premium.markPrice):null;
    const indexPrice=premium?asNumber(premium.indexPrice):null;
    const openInterest=oi?asNumber(oi.openInterest):null;
    const openInterestUsd=openInterest!=null && markPrice!=null?openInterest*markPrice:null;
    const historyRows=history.map(row=>({
      timestamp:asNumber(row && row.timestamp),
      openInterest:asNumber(row && row.sumOpenInterest),
      openInterestValue:asNumber(row && row.sumOpenInterestValue)
    })).filter(row=>row.openInterest!=null && row.openInterest>0).sort((a,b)=>(a.timestamp||0)-(b.timestamp||0));
    let oiChangePct=null;
    if(historyRows.length>=2){
      const first=historyRows[0].openInterest,last=historyRows[historyRows.length-1].openInterest;
      if(first>0) oiChangePct=(last-first)/first*100;
    }
    const candles=Array.isArray(input.candles)?input.candles:[];
    const lastClose=candles.length?asNumber(candles[candles.length-1].close ?? candles[candles.length-1].c):null;
    const previousClose=candles.length>1?asNumber(candles[candles.length-2].close ?? candles[candles.length-2].c):null;
    const priceChangePct=lastClose!=null && previousClose>0?(lastClose-previousClose)/previousClose*100:null;
    let positioningContext="INSUFFICIENT HISTORY";
    if(oiChangePct!=null && priceChangePct!=null){
      if(oiChangePct>0.2 && priceChangePct>0.05) positioningContext="PRICE_UP_OI_UP";
      else if(oiChangePct>0.2 && priceChangePct< -0.05) positioningContext="PRICE_DOWN_OI_UP";
      else if(oiChangePct< -0.2 && priceChangePct>0.05) positioningContext="PRICE_UP_OI_DOWN";
      else if(oiChangePct< -0.2 && priceChangePct< -0.05) positioningContext="PRICE_DOWN_OI_DOWN";
      else positioningContext="MIXED_OR_FLAT";
    }
    if(fundingRate==null && openInterest==null && !historyRows.length){
      return {ready:false,status:"DERIVATIVES DATA UNAVAILABLE",reason:"Binance USD-M perpetual funding and open-interest data are not currently available."};
    }
    return {
      ready:true,status:"BINANCE USD-M PERPETUAL CONTEXT",
      provider:"Binance USD-M futures public market data",
      fundingRate,fundingRatePct:fundingRate==null?null:fundingRate*100,
      fundingBias:fundingRate==null?"UNAVAILABLE":fundingRate>0.0001?"POSITIVE · longs pay shorts":fundingRate< -0.0001?"NEGATIVE · shorts pay longs":"NEAR NEUTRAL",
      nextFundingTime:premium?asNumber(premium.nextFundingTime):null,
      markPrice,indexPrice,basisPct:markPrice!=null && indexPrice>0?(markPrice-indexPrice)/indexPrice*100:null,
      openInterest,openInterestUsd,oiHistoryCount:historyRows.length,oiChangePct,
      oiLatest:historyRows.length?historyRows[historyRows.length-1]:null,
      priceChangePct,positioningContext,
      disclaimer:"Funding and open interest describe Binance USD-M perpetual derivatives, not spot positioning or the whole crypto market. Price/OI labels are heuristic context, not proof of trader intent."
    };
  }

  function analyze(input = {}) {
    const candles=normalizeCandles(input.candles || []);
    return {
      volumeProfile:analyzeVolumeProfile({candles,bins:input.bins,valueAreaFraction:input.valueAreaFraction}),
      cvd:analyzeCvd({candles}),
      footprint:analyzeFootprint({trades:input.trades}),
      orderBook:analyzeOrderBook(input.orderBook || {}),
      derivatives:analyzeDerivatives({
        candles,premiumIndex:input.premiumIndex,openInterest:input.openInterest,
        openInterestHistory:input.openInterestHistory
      })
    };
  }

  return Object.freeze({
    normalizeCandles,analyzeVolumeProfile,analyzeCvd,analyzeFootprint,
    analyzeOrderBook,analyzeDerivatives,analyze
  });
});
