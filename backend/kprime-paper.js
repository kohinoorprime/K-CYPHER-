(() => {
  'use strict';
  const INTERVAL_MS = Object.freeze({'1m':60000,'5m':300000,'15m':900000,'1h':3600000,'4h':14400000,'1d':86400000});
  const positive = n => Number.isFinite(n) && n > 0;
  const validSymbol = s => typeof s === 'string' && /^[A-Z0-9]{2,20}$/.test(s);

  function createRecord(signal, options = {}) {
    const now = options.now == null ? Date.now() : Number(options.now);
    const symbol = String(signal && signal.symbol || '').trim().toUpperCase();
    const interval = signal && signal.interval, step = INTERVAL_MS[interval];
    const direction = signal && signal.direction;
    const signalPrice = Number(signal && signal.signalPrice);
    const stopLoss = Number(signal && signal.stopLoss);
    const takeProfit = Number(signal && signal.takeProfit);
    const feeBpsPerSide = options.feeBpsPerSide == null ? 10 : Number(options.feeBpsPerSide);
    const slippageBpsPerSide = options.slippageBpsPerSide == null ? 5 : Number(options.slippageBpsPerSide);
    const maxHoldBars = options.maxHoldBars == null ? 24 : Number(options.maxHoldBars);
    if (!validSymbol(symbol) || !step || !Number.isFinite(now) ||
        (direction !== 1 && direction !== -1) ||
        !positive(signalPrice) || !positive(stopLoss) || !positive(takeProfit) ||
        (direction === 1 && !(stopLoss < signalPrice && takeProfit > signalPrice)) ||
        (direction === -1 && !(stopLoss > signalPrice && takeProfit < signalPrice)) ||
        !Number.isFinite(feeBpsPerSide) || feeBpsPerSide < 0 || feeBpsPerSide > 1000 ||
        !Number.isFinite(slippageBpsPerSide) || slippageBpsPerSide < 0 || slippageBpsPerSide > 1000 ||
        !Number.isInteger(maxHoldBars) || maxHoldBars < 1 || maxHoldBars > 1000) return null;
    const signalId = String(signal.signalId || '');
    return {
      id: signalId || [symbol,interval,direction,now].join('-'),
      signalId: signalId || null, symbol, interval, direction, signalPrice, stopLoss, takeProfit,
      score: Number.isFinite(Number(signal.score)) ? Number(signal.score) : null,
      feedMode: signal.feedMode === 'live' ? 'live' : 'offline',
      createdAt: now, entryTime: Math.ceil(now / step) * step, status: 'pending',
      entryPrice: null, entryAt: null, exitPrice: null, exitAt: null, exitReason: null,
      barsHeld: 0, lastProcessedTime: null, maxHoldBars, feeBpsPerSide,
      slippageBpsPerSide, grossR: null, feeCostR: null, slippageCostR: null,
      netR: null, outcome: null, dataGap: false
    };
  }

  function normalizeCandles(input) {
    if (!Array.isArray(input)) return [];
    const sorted = input.map(c => {
      if (!c || typeof c !== 'object') return null;
      const time=Number(c.time),open=Number(c.open),high=Number(c.high),low=Number(c.low),close=Number(c.close);
      if (!Number.isFinite(time) || !positive(open) || !positive(high) || !positive(low) ||
          !positive(close) || high<low || high<open || high<close || low>open || low>close) return null;
      return {time,open,high,low,close};
    }).filter(Boolean).sort((a,b)=>a.time-b.time);
    return sorted.filter((c,i)=>i===0 || c.time!==sorted[i-1].time);
  }

  function closeTrade(r,c,exitPrice,reason) {
    const risk=Math.abs(r.entryPrice-r.stopLoss);
    if (!positive(risk) || !positive(exitPrice)) {
      r.status='paused'; r.pauseReason='invalid_risk_or_exit_price'; return r;
    }
    const feeRate=r.feeBpsPerSide/10000,slipRate=r.slippageBpsPerSide/10000,dir=r.direction;
    const entryExec=r.entryPrice*(1+dir*slipRate),exitExec=exitPrice*(1-dir*slipRate);
    const fee=(entryExec+exitExec)*feeRate;
    const slip=Math.abs(entryExec-r.entryPrice)+Math.abs(exitExec-exitPrice);
    const gross=dir*(exitPrice-r.entryPrice),net=dir*(exitExec-entryExec)-fee;
    r.status='closed'; r.exitPrice=exitPrice; r.exitAt=c.time; r.exitReason=reason;
    r.grossR=gross/risk; r.feeCostR=fee/risk; r.slippageCostR=slip/risk; r.netR=net/risk;
    r.outcome=r.netR>1e-9?'win':r.netR< -1e-9?'loss':'breakeven';
    return r;
  }

  function processRecord(inputRecord,inputCandles,options={}) {
    const r=Object.assign({},inputRecord),step=INTERVAL_MS[r.interval];
    const now=options.now==null?Date.now():Number(options.now);
    if (!step || !Number.isFinite(now) || !['pending','open'].includes(r.status)) return r;
    const candles=normalizeCandles(inputCandles).filter(c=>c.time+step<=now);
    if (!candles.length) return r;
    if (r.status==='pending') {
      const idx=candles.findIndex(c=>c.time===r.entryTime);
      if (idx<0) {
        if (candles[candles.length-1].time>r.entryTime) {r.status='skipped';r.skipReason='entry_candle_missing';}
        return r;
      }
      const entry=candles[idx].open;
      if ((r.direction===1 && !(r.stopLoss<entry && r.takeProfit>entry)) ||
          (r.direction===-1 && !(r.stopLoss>entry && r.takeProfit<entry))) {
        r.status='skipped';r.skipReason='gap_invalidated_levels';return r;
      }
      r.status='open';r.entryPrice=entry;r.entryAt=candles[idx].time;r.lastProcessedTime=null;r.barsHeld=0;
    }
    for (const c of candles) {
      if (c.time<r.entryAt || (r.lastProcessedTime!=null && c.time<=r.lastProcessedTime)) continue;
      if (r.lastProcessedTime!=null && c.time!==r.lastProcessedTime+step) {r.dataGap=true;break;}
      const stopHit=r.direction===1?c.low<=r.stopLoss:c.high>=r.stopLoss;
      const targetHit=r.direction===1?c.high>=r.takeProfit:c.low<=r.takeProfit;
      r.barsHeld++;r.lastProcessedTime=c.time;
      // Stop-first is conservative when one OHLC candle touches both levels.
      if (stopHit) {
        const gap=r.direction===1?c.open<r.stopLoss:c.open>r.stopLoss;
        return closeTrade(r,c,gap?c.open:r.stopLoss,'stop');
      }
      if (targetHit) {
        const favorableTargetGap=r.direction===1?c.open>r.takeProfit:c.open<r.takeProfit;
        return closeTrade(r,c,favorableTargetGap?c.open:r.takeProfit,'target');
      }
      if (r.barsHeld>=r.maxHoldBars) return closeTrade(r,c,c.close,'time');
    }
    return r;
  }

  function advanceRecords(records,candles,options={}) {
    if (!Array.isArray(records)) return [];
    return records.map(r => {
      if (options.symbol && r.symbol!==options.symbol) return r;
      if (options.interval && r.interval!==options.interval) return r;
      return processRecord(r,candles,options);
    });
  }

  function summarize(input) {
    const records=Array.isArray(input)?input:[];
    const trades=records.filter(r=>r && r.status==='closed' && Number.isFinite(r.netR))
      .slice().sort((a,b)=>(a.exitAt||0)-(b.exitAt||0));
    const wins=trades.filter(t=>t.outcome==='win').length;
    const losses=trades.filter(t=>t.outcome==='loss').length;
    const breakeven=trades.filter(t=>t.outcome==='breakeven').length;
    const profit=trades.reduce((s,t)=>s+Math.max(0,t.netR),0);
    const loss=trades.reduce((s,t)=>s+Math.min(0,t.netR),0);
    const totalNetR=trades.reduce((s,t)=>s+t.netR,0);
    const totalGrossR=trades.reduce((s,t)=>s+(t.grossR||0),0);
    const feeCostR=trades.reduce((s,t)=>s+(t.feeCostR||0),0);
    const slippageCostR=trades.reduce((s,t)=>s+(t.slippageCostR||0),0);
    let equity=0,peak=0,maxDrawdownR=0;
    trades.forEach(t=>{equity+=t.netR;peak=Math.max(peak,equity);maxDrawdownR=Math.max(maxDrawdownR,peak-equity);});
    const totalTrades=trades.length;
    return {
      totalTrades,wins,losses,breakeven,
      pending:records.filter(r=>r && r.status==='pending').length,
      open:records.filter(r=>r && r.status==='open').length,
      skipped:records.filter(r=>r && r.status==='skipped').length,
      winRatePct:totalTrades?wins/totalTrades*100:null,
      profitFactor:loss<0?profit/Math.abs(loss):profit>0?Infinity:null,
      expectancyR:totalTrades?totalNetR/totalTrades:null,maxDrawdownR,totalNetR,totalGrossR,
      feeCostR,slippageCostR,trades
    };
  }

  const api=Object.freeze({INTERVAL_MS,createRecord,processRecord,advanceRecords,summarize});
  if (typeof module==='object' && module && module.exports) module.exports=api;
  if (typeof window!=='undefined') window.KPrimePaper=api;
})();