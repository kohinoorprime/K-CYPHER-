/* K-PRIME market structure engine.
 * Swing pivots are exposed only after rightBars future candles have CLOSED.
 * BOS/CHoCH/MSS events are stamped on the actual break candle; no pivot is backdated as known earlier.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeMarketStructure = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const finite = Number.isFinite;
  const mean = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
  const clamp = (n,lo,hi)=>Math.max(lo,Math.min(hi,n));

  function normalizeCandles(input) {
    if (!Array.isArray(input)) throw new TypeError("Candles must be an array");
    return input.map((raw,index)=>{
      if(!raw||typeof raw!=="object") throw new TypeError("Invalid candle at index "+index);
      const c={open:Number(raw.open??raw.o),high:Number(raw.high??raw.h),
        low:Number(raw.low??raw.l),close:Number(raw.close??raw.c),
        volume:Number(raw.volume??raw.v??0),time:raw.time??raw.timestamp??null};
      if(![c.open,c.high,c.low,c.close,c.volume].every(finite)||c.open<=0||c.high<=0||
        c.low<=0||c.close<=0||c.volume<0||c.high<Math.max(c.open,c.close)||
        c.low>Math.min(c.open,c.close)||c.high<c.low) {
        throw new RangeError("Invalid OHLCV values at candle "+index);
      }
      return c;
    });
  }

  function atrAt(candles,index,period=14) {
    const start=Math.max(0,index-period+1), ranges=[];
    for(let i=start;i<=index;i++){
      const c=candles[i], previous=i?candles[i-1].close:c.open;
      ranges.push(Math.max(c.high-c.low,Math.abs(c.high-previous),Math.abs(c.low-previous)));
    }
    return mean(ranges);
  }

  function detectPivots(candles,leftBars,rightBars) {
    const highs=[],lows=[],n=candles.length;
    for(let pivot=leftBars;pivot<n-rightBars;pivot++){
      const slice=candles.slice(pivot-leftBars,pivot+rightBars+1);
      const high=candles[pivot].high,low=candles[pivot].low;
      const max=Math.max(...slice.map(c=>c.high));
      const min=Math.min(...slice.map(c=>c.low));
      if(high===max&&slice.slice(leftBars+1).every(c=>c.high<high)){
        highs.push({type:"HIGH",index:pivot,confirmIndex:pivot+rightBars,
          time:candles[pivot].time,confirmTime:candles[pivot+rightBars].time,price:high});
      }
      if(low===min&&slice.slice(leftBars+1).every(c=>c.low>low)){
        lows.push({type:"LOW",index:pivot,confirmIndex:pivot+rightBars,
          time:candles[pivot].time,confirmTime:candles[pivot+rightBars].time,price:low});
      }
    }
    return {highs,lows};
  }

  function analyze(input={}) {
    const candles=normalizeCandles(input.candles||[]);
    const n=candles.length;
    const leftBars=Number.isInteger(input.leftBars)?clamp(input.leftBars,1,10):3;
    const rightBars=Number.isInteger(input.rightBars)?clamp(input.rightBars,1,10):3;
    const atrPeriod=Number.isInteger(input.atrPeriod)?clamp(input.atrPeriod,5,50):14;
    const equalToleranceAtr=finite(input.equalToleranceAtr)?clamp(input.equalToleranceAtr,0.02,0.5):0.12;
    if(n<leftBars+rightBars+5) return {
      ready:false,status:"DATA INSUFFICIENT",timeframe:input.timeframe||null,
      pivots:{highs:[],lows:[]},labels:[],breaks:[],sweeps:[],
      supportResistance:[],equalHighs:[],equalLows:[],trend:"UNKNOWN",
      reason:"More closed candles are required for confirmed market structure."
    };

    const raw=detectPivots(candles,leftBars,rightBars);
    const labels=[],confirmedHighs=[],confirmedLows=[],breaks=[],sweeps=[];
    let highCursor=0,lowCursor=0,lastHigh=null,lastLow=null,priorHigh=null,priorLow=null;
    let bias=0,brokenHighConfirm=-1,brokenLowConfirm=-1,sweptHighConfirm=-1,sweptLowConfirm=-1;
    const breakBodyAtr=finite(input.mssBodyAtr)?clamp(input.mssBodyAtr,0.2,2):0.65;

    for(let i=0;i<n;i++){
      while(highCursor<raw.highs.length&&raw.highs[highCursor].confirmIndex<=i){
        const pivot=Object.assign({},raw.highs[highCursor++]);
        pivot.label=!priorHigh?"SH":pivot.price>priorHigh.price?"HH":
          pivot.price<priorHigh.price?"LH":"EQH";
        priorHigh=pivot;lastHigh=pivot;confirmedHighs.push(pivot);labels.push(pivot);
      }
      while(lowCursor<raw.lows.length&&raw.lows[lowCursor].confirmIndex<=i){
        const pivot=Object.assign({},raw.lows[lowCursor++]);
        pivot.label=!priorLow?"SL":pivot.price>priorLow.price?"HL":
          pivot.price<priorLow.price?"LL":"EQL";
        priorLow=pivot;lastLow=pivot;confirmedLows.push(pivot);labels.push(pivot);
      }

      const candle=candles[i],previous=i?candles[i-1]:null,atr=atrAt(candles,i,atrPeriod);
      const bullishBreak=!!(lastHigh&&lastHigh.confirmIndex<i&&lastHigh.confirmIndex!==brokenHighConfirm&&
        previous&&previous.close<=lastHigh.price&&candle.close>lastHigh.price);
      const bearishBreak=!!(lastLow&&lastLow.confirmIndex<i&&lastLow.confirmIndex!==brokenLowConfirm&&
        previous&&previous.close>=lastLow.price&&candle.close<lastLow.price);
      if(bullishBreak&&bearishBreak){
        breaks.push({type:"AMBIGUOUS_BREAK",direction:"NEUTRAL",index:i,time:candle.time,
          highLevel:lastHigh.price,lowLevel:lastLow.price,
          highPivotConfirmIndex:lastHigh.confirmIndex,lowPivotConfirmIndex:lastLow.confirmIndex,
          biasBefore:bias,
          description:"One OHLC candle closed beyond both the latest confirmed swing high and swing low; direction is ambiguous from candle data alone."});
        brokenHighConfirm=lastHigh.confirmIndex;
        brokenLowConfirm=lastLow.confirmIndex;
      }else if(bullishBreak){
        const displacement=atr>0?Math.abs(candle.close-candle.open)/atr:0;
        const eventType=bias<0?(displacement>=breakBodyAtr?"MSS":"CHoCH"):"BOS";
        breaks.push({type:eventType,direction:"BULLISH",index:i,time:candle.time,
          level:lastHigh.price,pivotIndex:lastHigh.index,pivotConfirmIndex:lastHigh.confirmIndex,
          displacementAtr:Number(displacement.toFixed(3)),biasBefore:bias,
          description:eventType==="BOS"?"Close broke the latest confirmed swing high in the current bullish direction.":
            "Close broke the latest confirmed swing high against the prior bearish/neutral structure."});
        brokenHighConfirm=lastHigh.confirmIndex;bias=1;
      }else if(bearishBreak){
        const displacement=atr>0?Math.abs(candle.close-candle.open)/atr:0;
        const eventType=bias>0?(displacement>=breakBodyAtr?"MSS":"CHoCH"):"BOS";
        breaks.push({type:eventType,direction:"BEARISH",index:i,time:candle.time,
          level:lastLow.price,pivotIndex:lastLow.index,pivotConfirmIndex:lastLow.confirmIndex,
          displacementAtr:Number(displacement.toFixed(3)),biasBefore:bias,
          description:eventType==="BOS"?"Close broke the latest confirmed swing low in the current bearish direction.":
            "Close broke the latest confirmed swing low against the prior bullish/neutral structure."});
        brokenLowConfirm=lastLow.confirmIndex;bias=-1;
      }

      if(lastHigh&&lastHigh.confirmIndex<i&&lastHigh.confirmIndex!==sweptHighConfirm&&
         candle.high>lastHigh.price+atr*equalToleranceAtr&&candle.close<lastHigh.price){
        sweeps.push({type:"BSL_SWEEP",direction:"BEARISH_REJECTION",index:i,time:candle.time,
          level:lastHigh.price,pivotIndex:lastHigh.index,pivotConfirmIndex:lastHigh.confirmIndex,
          description:"Price traded above a confirmed swing high and closed back below it."});
        sweptHighConfirm=lastHigh.confirmIndex;
      }
      if(lastLow&&lastLow.confirmIndex<i&&lastLow.confirmIndex!==sweptLowConfirm&&
         candle.low<lastLow.price-atr*equalToleranceAtr&&candle.close>lastLow.price){
        sweeps.push({type:"SSL_SWEEP",direction:"BULLISH_REJECTION",index:i,time:candle.time,
          level:lastLow.price,pivotIndex:lastLow.index,pivotConfirmIndex:lastLow.confirmIndex,
          description:"Price traded below a confirmed swing low and closed back above it."});
        sweptLowConfirm=lastLow.confirmIndex;
      }
    }

    const currentAtr=atrAt(candles,n-1,atrPeriod)||0;
    const equalHighs=[],equalLows=[];
    function pairEqual(pivots,target,type){
      const recent=pivots.slice(-30);
      for(let i=0;i<recent.length&&target.length<20;i++) {
        for(let j=i+1;j<recent.length&&target.length<20;j++){
          const a=recent[i],b=recent[j];
          if(Math.abs(a.price-b.price)<=Math.max(currentAtr*equalToleranceAtr,candles[n-1].close*0.0005)){
            target.push({type,price:(a.price+b.price)/2,firstIndex:a.index,secondIndex:b.index,
              confirmedAt:Math.max(a.confirmIndex,b.confirmIndex),status:"LIQUIDITY POOL CANDIDATE"});
          }
        }
      }
    }
    pairEqual(confirmedHighs,equalHighs,"BSL");
    pairEqual(confirmedLows,equalLows,"SSL");

    const zones=[];
    for(const p of confirmedHighs.slice(-4)){
      const pad=Math.max(currentAtr*0.12,p.price*0.0003);
      zones.push({type:"RESISTANCE",low:p.price-pad,high:p.price+pad,
        pivotIndex:p.index,confirmedAt:p.confirmIndex,label:p.label});
    }
    for(const p of confirmedLows.slice(-4)){
      const pad=Math.max(currentAtr*0.12,p.price*0.0003);
      zones.push({type:"SUPPORT",low:p.price-pad,high:p.price+pad,
        pivotIndex:p.index,confirmedAt:p.confirmIndex,label:p.label});
    }
    const recentHigh=confirmedHighs.at(-1)||null,recentLow=confirmedLows.at(-1)||null;
    let fib=null;
    if(recentHigh&&recentLow){
      const low=Math.min(recentHigh.price,recentLow.price),high=Math.max(recentHigh.price,recentLow.price);
      const range=high-low;
      if(range>0) fib={
        swingLow:low,swingHigh:high,
        levels:{
          "0.236":high-range*0.236,"0.382":high-range*0.382,
          "0.5":high-range*0.5,"0.618":high-range*0.618,"0.786":high-range*0.786
        },
        direction:recentLow.index<recentHigh.index?"UPSIDE_SWING":"DOWNSIDE_SWING"
      };
    }
    const lineFromPivots=(points)=>{
      if(points.length<2)return null;
      const a=points[points.length-2],b=points[points.length-1];
      if(b.index===a.index)return null;
      const slope=(b.price-a.price)/(b.index-a.index);
      return {startIndex:a.index,endIndex:b.index,startPrice:a.price,endPrice:b.price,
        slopePerCandle:Number(slope.toFixed(8)),
        projectedPrice:Number((b.price+slope*(n-1-b.index)).toFixed(8)),
        direction:slope>0?"UP":slope<0?"DOWN":"FLAT",
        confirmedAt:Math.max(a.confirmIndex,b.confirmIndex)};
    };
    const trendlines={resistance:lineFromPivots(confirmedHighs),support:lineFromPivots(confirmedLows)};
    const channels=trendlines.resistance&&trendlines.support?{
      upper:trendlines.resistance,lower:trendlines.support,
      parallel:Math.abs(trendlines.resistance.slopePerCandle-trendlines.support.slopePerCandle)<=
        Math.max(currentAtr*0.015,0.0000001)
    }:null;
    const rangeWindow=candles.slice(-20);
    const rangeHigh=Math.max(...rangeWindow.map(c=>c.high));
    const rangeLow=Math.min(...rangeWindow.map(c=>c.low));
    const rangeWidth=rangeHigh-rangeLow;
    const shortAtr=atrAt(candles,n-1,5);
    const longAtr=atrAt(candles,n-1,20);
    const compressionRatio=longAtr>0?shortAtr/longAtr:null;
    let path=0;
    for(let i=Math.max(1,n-20);i<n;i++)path+=Math.abs(candles[i].close-candles[i-1].close);
    const efficiency=path>0?Math.abs(candles[n-1].close-candles[Math.max(0,n-20)].close)/path:0;
    const priceAction={
      rangeHigh,rangeLow,rangeWidthAtr:currentAtr>0?Number((rangeWidth/currentAtr).toFixed(2)):null,
      rangePositionPct:rangeWidth>0?Number(((candles[n-1].close-rangeLow)/rangeWidth*100).toFixed(1)):50,
      directionalEfficiency:Number(efficiency.toFixed(3)),
      compressionRatio:compressionRatio==null?null:Number(compressionRatio.toFixed(3)),
      compression:compressionRatio!=null&&compressionRatio<0.7,
      consolidation:currentAtr>0&&rangeWidth/currentAtr<=5&&efficiency<=0.3,
      rangeExpansion:currentAtr>0&&(candles[n-1].high-candles[n-1].low)/currentAtr>=1.8
    };
    const trend=bias>0?"BULLISH":bias<0?"BEARISH":
      recentHigh&&recentLow&&recentHigh.index>recentLow.index?"RISING_SWING":
      recentHigh&&recentLow?"FALLING_SWING":"RANGE / UNCONFIRMED";
    const outputHighs=confirmedHighs.map(x=>Object.assign({},x));
    const outputLows=confirmedLows.map(x=>Object.assign({},x));
    return {
      ready:true,status:"STRUCTURE READY",timeframe:input.timeframe||null,
      candleCount:n,latestClose:candles[n-1].close,atr:Number(currentAtr.toFixed(8)),
      settings:{leftBars,rightBars,atrPeriod,equalToleranceAtr,breakBodyAtr},
      pivots:{highs:outputHighs,lows:outputLows},
      labels:labels.map(x=>({type:x.type,index:x.index,confirmIndex:x.confirmIndex,
        time:x.time,confirmTime:x.confirmTime,price:x.price,label:x.label})),
      breaks,sweeps,equalHighs,equalLows,supportResistance:zones,
      trend,bias:bias>0?"BULLISH":bias<0?"BEARISH":"NEUTRAL",
      latestSwing:{high:recentHigh,low:recentLow},
      trendlines,channels,priceAction,
      fibonacci:fib,
      disclaimer:"Pivots become usable only after rightBars closed candles. BOS/CHoCH/MSS are rule-based close-confirmed classifications, not forecasts."
    };
  }

  return Object.freeze({normalizeCandles,detectPivots,analyze});
});
