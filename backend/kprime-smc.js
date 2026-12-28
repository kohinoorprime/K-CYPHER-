/* K-PRIME Smart Money Concepts (SMC) research layer.
 * All events are based on closed candles and confirmed market-structure pivots.
 * Zones are descriptive rule-based candidates, not institutional order-flow facts.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeSMC = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const finite = Number.isFinite;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));

  function normalizeCandles(input) {
    if(!Array.isArray(input)) throw new TypeError("Candles must be an array");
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

  function analyze(input={}) {
    const candles=normalizeCandles(input.candles||[]);
    const n=candles.length;
    if(n<10) return {
      ready:false,status:"DATA INSUFFICIENT",fvg:[],inverseFvg:[],orderBlocks:[],
      mitigationBlocks:[],breakerBlocks:[],rejectionBlocks:[],liquidity:{bsl:[],ssl:[],sweeps:[]},
      inducements:[],dealingRange:null,reason:"At least 10 closed candles are required for SMC context."
    };
    let structure=input.structure||null;
    const marketStructureApi=typeof window!=="undefined"?window.KPrimeMarketStructure:null;
    if(!structure&&marketStructureApi&&typeof marketStructureApi.analyze==="function"){
      structure=marketStructureApi.analyze({candles,timeframe:input.timeframe});
    }
    structure=structure||{pivots:{highs:[],lows:[]},breaks:[],sweeps:[],equalHighs:[],equalLows:[],latestSwing:null};
    const atr=finite(input.atr)?input.atr:
      (structure.atr>0?structure.atr:averageTrueRange(candles,14));
    const gapAtr=finite(input.minimumFvgAtr)?clamp(input.minimumFvgAtr,0,2):0.05;
    const obLookback=Number.isInteger(input.orderBlockLookback)?clamp(input.orderBlockLookback,2,12):6;
    const fvgScanBars=Number.isInteger(input.fvgScanBars)?clamp(input.fvgScanBars,30,1000):240;
    const fvg=[],inverseFvg=[],orderBlocks=[],rejectionBlocks=[];

    // Re-evaluate only a bounded recent FVG window so long histories stay linear-bounded.
    // Each retained gap scans only later candles within this maximum window.
    for(let i=Math.max(2,n-fvgScanBars);i<n;i++){
      const a=candles[i-2],c=candles[i],minGap=Math.max(0,atr*gapAtr);
      if(c.low-a.high>minGap){
        const zone={id:"bull-fvg-"+i,type:"BULLISH_FVG",direction:"BULLISH",
          low:a.high,high:c.low,createdAtIndex:i,createdAt:c.time,
          firstCandleIndex:i-2,middleCandleIndex:i-1,status:"UNMITIGATED",
          mitigatedAtIndex:null,filledAtIndex:null,invalidatedAtIndex:null};
        updateFvg(zone,candles,i);
        fvg.push(zone);
      } else if(a.low-c.high>minGap){
        const zone={id:"bear-fvg-"+i,type:"BEARISH_FVG",direction:"BEARISH",
          low:c.high,high:a.low,createdAtIndex:i,createdAt:c.time,
          firstCandleIndex:i-2,middleCandleIndex:i-1,status:"UNMITIGATED",
          mitigatedAtIndex:null,filledAtIndex:null,invalidatedAtIndex:null};
        updateFvg(zone,candles,i);
        fvg.push(zone);
      }
    }

    // Order Block candidates are the last opposite-colour candle before a
    // close-confirmed BOS/CHoCH/MSS event. Zone is the full source candle range.
    const breaks=Array.isArray(structure.breaks)?structure.breaks:[];
    const recentBreaks=breaks.slice(-80);
    for(const event of recentBreaks){
      const direction=event.direction;
      const start=Math.max(0,event.index-obLookback);
      let found=-1;
      for(let j=event.index-1;j>=start;j--){
        const c=candles[j];
        if((direction==="BULLISH"&&c.close<c.open)||(direction==="BEARISH"&&c.close>c.open)){
          found=j;break;
        }
      }
      if(found<0) continue;
      const base=candles[found];
      const block={id:(direction==="BULLISH"?"bull-ob-":"bear-ob-")+found+"-"+event.index,
        type:direction==="BULLISH"?"BULLISH_ORDER_BLOCK":"BEARISH_ORDER_BLOCK",
        direction,low:base.low,high:base.high,sourceCandleIndex:found,
        createdAtIndex:event.index,createdAt:event.time,structureEvent:event.type,
        structureLevel:event.level,status:"ACTIVE",mitigatedAtIndex:null,invalidatedAtIndex:null};
      for(let j=event.index+1;j<n;j++){
        const c=candles[j];
        const invalid=direction==="BULLISH"?c.close<block.low:c.close>block.high;
        if(invalid){block.status="BREAKER";block.invalidatedAtIndex=j;break;}
        const overlaps=c.low<=block.high&&c.high>=block.low;
        if(overlaps&&block.status==="ACTIVE"){
          block.status="MITIGATED";block.mitigatedAtIndex=j;
        }
      }
      orderBlocks.push(block);
    }

    // Rejection blocks are wick-rejection candidates at already confirmed pivots.
    const pivots=[...(structure.pivots&&structure.pivots.highs||[]),...(structure.pivots&&structure.pivots.lows||[])];
    for(const pivot of pivots.slice(-40)){
      const c=candles[pivot.index];if(!c)continue;
      const body=Math.max(Math.abs(c.close-c.open),c.close*0.00001);
      const upper=c.high-Math.max(c.open,c.close);
      const lower=Math.min(c.open,c.close)-c.low;
      if(pivot.type==="HIGH"&&upper>=body*2&&c.close<c.high-(c.high-c.low)*0.35){
        rejectionBlocks.push({type:"BEARISH_REJECTION_BLOCK",direction:"BEARISH",
          low:Math.max(c.open,c.close),high:c.high,pivotIndex:pivot.index,
          confirmedAt:pivot.confirmIndex,status:"CONFIRMED_WICK_REJECTION"});
      }
      if(pivot.type==="LOW"&&lower>=body*2&&c.close>c.low+(c.high-c.low)*0.35){
        rejectionBlocks.push({type:"BULLISH_REJECTION_BLOCK",direction:"BULLISH",
          low:c.low,high:Math.min(c.open,c.close),pivotIndex:pivot.index,
          confirmedAt:pivot.confirmIndex,status:"CONFIRMED_WICK_REJECTION"});
      }
    }

    const bsl=(structure.equalHighs||[]).map(x=>Object.assign({name:"Equal-high liquidity pool"},x));
    const ssl=(structure.equalLows||[]).map(x=>Object.assign({name:"Equal-low liquidity pool"},x));
    const latestSwing=structure.latestSwing||{};
    if(latestSwing.high) bsl.push({type:"BSL",price:latestSwing.high.price,
      pivotIndex:latestSwing.high.index,confirmedAt:latestSwing.high.confirmIndex,
      status:"SWING-HIGH LIQUIDITY CANDIDATE",name:"Latest confirmed swing high"});
    if(latestSwing.low) ssl.push({type:"SSL",price:latestSwing.low.price,
      pivotIndex:latestSwing.low.index,confirmedAt:latestSwing.low.confirmIndex,
      status:"SWING-LOW LIQUIDITY CANDIDATE",name:"Latest confirmed swing low"});
    const sweeps=(structure.sweeps||[]).slice(-30);

    // Inducement is only a heuristic candidate when a liquidity sweep is followed
    // quickly by a close-confirmed structure break in the opposite direction.
    const inducements=[];
    for(const sweep of sweeps){
      const expected=sweep.type==="SSL_SWEEP"?"BULLISH":"BEARISH";
      const follow=breaks.find(event=>event.index>sweep.index&&event.index<=sweep.index+3&&event.direction===expected);
      if(follow) inducements.push({
        type:"INDUCEMENT_CANDIDATE",direction:expected,sweepIndex:sweep.index,
        structureBreakIndex:follow.index,liquidityType:sweep.type,
        confirmedAt:follow.index,
        description:"Liquidity sweep followed by an opposite-direction confirmed structure break; heuristic classification."
      });
    }

    // Premium / discount is measured against the latest confirmed swing range.
    let dealingRange=null;
    if(latestSwing.high&&latestSwing.low){
      const high=latestSwing.high.price,low=latestSwing.low.price,mid=(high+low)/2;
      const close=candles[n-1].close;
      dealingRange={
        high,low,equilibrium:mid,
        premium:{low:mid,high},discount:{low,high:mid},
        currentPrice:close,
        location:close>mid?"PREMIUM":close<mid?"DISCOUNT":"EQUILIBRIUM",
        rangePct:high>low?Number(((close-low)/(high-low)*100).toFixed(2)):50,
        latestPivotConfirmation:Math.max(latestSwing.high.confirmIndex,latestSwing.low.confirmIndex)
      };
    }

    const mitigationBlocks=orderBlocks.filter(x=>x.status==="MITIGATED");
    const breakerBlocks=orderBlocks.filter(x=>x.status==="BREAKER");
    return {
      ready:true,status:"SMC RESEARCH READY",timeframe:input.timeframe||structure.timeframe||null,
      candleCount:n,atr:Number(atr.toFixed(8)),
      scanWindow:{fvgCandles:Math.min(n,fvgScanBars),structureBreaks:recentBreaks.length},
      fvg:fvg.slice(-40),inverseFvg:fvg.filter(x=>x.status==="INVERSE_FVG").slice(-20).map(x=>({
        id:x.id,type:"INVERSE_FVG",direction:x.inverseDirection,originalDirection:x.direction,low:x.low,high:x.high,
        createdAtIndex:x.createdAtIndex,invalidatedAtIndex:x.invalidatedAtIndex
      })),
      orderBlocks:orderBlocks.slice(-30),mitigationBlocks:mitigationBlocks.slice(-20),
      breakerBlocks:breakerBlocks.slice(-20),rejectionBlocks:rejectionBlocks.slice(-20),
      liquidity:{bsl:bsl.slice(-20),ssl:ssl.slice(-20),sweeps},
      inducements:inducements.slice(-20),dealingRange,
      disclaimer:"SMC labels are rule-based chart interpretations. They do not reveal actual institutional intent, hidden orders or guaranteed liquidity."
    };
  }

  function updateFvg(zone,candles,fromIndex){
    for(let j=fromIndex+1;j<candles.length;j++){
      const c=candles[j];
      const invalid=zone.direction==="BULLISH"?c.close<zone.low:c.close>zone.high;
      if(invalid){
        zone.status="INVERSE_FVG";zone.invalidatedAtIndex=j;
        zone.inverseDirection=zone.direction==="BULLISH"?"BEARISH":"BULLISH";
        break;
      }
      const overlaps=c.low<=zone.high&&c.high>=zone.low;
      if(overlaps&&!zone.mitigatedAtIndex) {
        zone.status="MITIGATED";zone.mitigatedAtIndex=j;
      }
      const filled=zone.direction==="BULLISH"?c.low<=zone.low:c.high>=zone.high;
      if(filled&&!zone.filledAtIndex){
        zone.status="FILLED";zone.filledAtIndex=j;
      }
    }
  }

  function averageTrueRange(candles,period){
    const start=Math.max(1,candles.length-period),values=[];
    for(let i=start;i<candles.length;i++){
      const c=candles[i],p=candles[i-1].close;
      values.push(Math.max(c.high-c.low,Math.abs(c.high-p),Math.abs(c.low-p)));
    }
    return values.length?values.reduce((a,b)=>a+b,0)/values.length:0;
  }

  return Object.freeze({normalizeCandles,analyze});
});
