(() => {
  'use strict';

  const finite = Number.isFinite;
  const average = values => values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;

  function ema(values, period) {
    const out = Array(values.length).fill(null);
    if (values.length < period) return out;
    let value = average(values.slice(0, period));
    out[period - 1] = value;
    const alpha = 2 / (period + 1);
    for (let i = period; i < values.length; i += 1) {
      value = values[i] * alpha + value * (1 - alpha);
      out[i] = value;
    }
    return out;
  }

  function rsi(values, period = 14) {
    const out = Array(values.length).fill(null);
    if (values.length <= period) return out;
    let gain = 0;
    let loss = 0;
    for (let i = 1; i <= period; i += 1) {
      const change = values[i] - values[i - 1];
      gain += Math.max(0, change);
      loss += Math.max(0, -change);
    }
    let avgGain = gain / period;
    let avgLoss = loss / period;
    const value = () => avgLoss === 0
      ? (avgGain === 0 ? 50 : 100)
      : 100 - 100 / (1 + avgGain / avgLoss);
    out[period] = value();
    for (let i = period + 1; i < values.length; i += 1) {
      const change = values[i] - values[i - 1];
      avgGain = (avgGain * (period - 1) + Math.max(0, change)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(0, -change)) / period;
      out[i] = value();
    }
    return out;
  }

  function macdHistogram(values) {
    const fast = ema(values, 12);
    const slow = ema(values, 26);
    const line = values.map((_, i) =>
      fast[i] == null || slow[i] == null ? null : fast[i] - slow[i]);
    const valid = line.filter(finite);
    const signalValid = ema(valid, 9);
    const signal = Array(values.length).fill(null);
    let index = 0;
    line.forEach((v, i) => {
      if (v != null) {
        signal[i] = signalValid[index];
        index += 1;
      }
    });
    return line.map((v, i) =>
      v == null || signal[i] == null ? null : v - signal[i]);
  }

  function atr(candles, period = 14) {
    const ranges = candles.map((c, i) => {
      if (i === 0) return c.high - c.low;
      const previous = candles[i - 1].close;
      return Math.max(
        c.high - c.low,
        Math.abs(c.high - previous),
        Math.abs(c.low - previous)
      );
    });
    const out = Array(candles.length).fill(null);
    if (ranges.length < period) return out;
    let value = average(ranges.slice(0, period));
    out[period - 1] = value;
    for (let i = period; i < ranges.length; i += 1) {
      value = (value * (period - 1) + ranges[i]) / period;
      out[i] = value;
    }
    return out;
  }

  function evaluate(input) {
    const source = input && Array.isArray(input.candles) ? input.candles : [];
    const candles = source.slice(-180);
    const regime = input && input.regime || null;
    const timeframe = input && input.timeframe || null;
    const empty = (status, reason) => ({
      timeframe, status, regime: regime && regime.regime || 'UNAVAILABLE',
      strategies: [], bestSetup: null, reason,
      note: 'Rule-based research only. Candle-close confirmation and independent validation are required.'
    });

    if (candles.length < 60) {
      return empty('DATA INSUFFICIENT', 'At least 60 valid OHLC candles are required.');
    }
    const valid = candles.every(c => c &&
      finite(c.open) && finite(c.high) && finite(c.low) && finite(c.close) &&
      c.open > 0 && c.high >= c.low && c.high >= c.open &&
      c.high >= c.close && c.low <= c.open && c.low <= c.close &&
      (c.volume == null || (finite(c.volume) && c.volume >= 0)));
    if (!valid) return empty('DATA INVALID', 'Invalid OHLCV candle detected; strategy evaluation was withheld.');

    const closes = candles.map(c => c.close);
    const opens = candles.map(c => c.open);
    const volumes = candles.map(c => finite(c.volume) ? c.volume : 0);
    const e9 = ema(closes, 9);
    const e21 = ema(closes, 21);
    const e50 = ema(closes, 50);
    const rs = rsi(closes);
    const mh = macdHistogram(closes);
    const av = atr(candles);
    const last = candles.length - 1;
    const prev = last - 1;
    const c = candles[last];
    const p = candles[prev];
    const required = [e9[last], e21[last], e50[last], rs[last], mh[last], av[last]];
    if (!required.every(finite) || ![e21[prev], av[prev]].every(finite)) {
      return empty('DATA INSUFFICIENT', 'Indicator warm-up is incomplete.');
    }

    const avgVolume = average(volumes.slice(Math.max(0, last - 20), last));
    const volumeRatio = avgVolume > 0 ? volumes[last] / avgVolume : null;
    const rangeHigh = Math.max(...candles.slice(last - 20, last).map(x => x.high));
    const rangeLow = Math.min(...candles.slice(last - 20, last).map(x => x.low));
    const candleRange = Math.max(1e-12, c.high - c.low);
    const closeLocation = (c.close - c.low) / candleRange;
    const ema50SlopeUp = e50[last] > e50[last - 5];
    const ema50SlopeDown = e50[last] < e50[last - 5];
    const trendUp = c.close > e50[last] && e9[last] > e21[last] &&
      e21[last] > e50[last] && ema50SlopeUp;
    const trendDown = c.close < e50[last] && e9[last] < e21[last] &&
      e21[last] < e50[last] && ema50SlopeDown;
    const volatilityBlocked = regime && regime.regime === 'HIGH VOLATILITY';
    const regimeName = regime && regime.regime;
    const rangeAllowed = !regimeName || regimeName === 'RANGE / SIDEWAYS' ||
      regimeName === 'TRANSITION / MIXED';
    const longTrendAllowed = !regimeName || regimeName === 'TRENDING UP';
    const shortTrendAllowed = !regimeName || regimeName === 'TRENDING DOWN';

    const make = (name, direction, checks, gate, gateReason) => {
      const passed = checks.filter(x => x.pass).length;
      const score = Math.round(passed / checks.length * 100);
      const ready = direction !== 'NEUTRAL' && passed === checks.length &&
        !volatilityBlocked && gate;
      let status = ready ? 'WATCH ' + direction : 'NO SETUP';
      if (volatilityBlocked || !gate) status = 'BLOCKED';
      const failures = checks.filter(x => !x.pass).map(x => x.label);
      if (volatilityBlocked) failures.unshift('High-volatility regime filter');
      if (!gate && gateReason) failures.unshift(gateReason);
      return {
        name, direction, status, alignmentScore: score,
        checks: checks.map(x => ({ label: x.label, passed: x.pass })),
        reason: ready
          ? 'All defined rule conditions align. Wait for a fully closed candle before any further review.'
          : failures.length ? 'Not confirmed: ' + failures.join('; ') : 'No complete rule alignment.',
        blocked: status === 'BLOCKED'
      };
    };

    const trendDirection = trendUp ? 'LONG' : trendDown ? 'SHORT' : 'NEUTRAL';
    const trendRsi = trendUp ? rs[last] >= 50 && rs[last] <= 68
      : trendDown ? rs[last] >= 32 && rs[last] <= 50 : false;
    const trendMacd = trendUp ? mh[last] > 0 : trendDown ? mh[last] < 0 : false;
    const trendGate = trendUp ? longTrendAllowed : trendDown ? shortTrendAllowed : true;
    const trendGateReason = trendUp && !longTrendAllowed
      ? 'Regime is not trending up'
      : trendDown && !shortTrendAllowed ? 'Regime is not trending down' : null;

    const breakoutUp = c.close > rangeHigh && p.close <= rangeHigh;
    const breakoutDown = c.close < rangeLow && p.close >= rangeLow;
    const breakoutDirection = breakoutUp ? 'LONG' : breakoutDown ? 'SHORT' : 'NEUTRAL';

    const retestUpZone = p.low <= e21[prev] + av[prev] * 0.25;
    const retestDownZone = p.high >= e21[prev] - av[prev] * 0.25;
    const retestUpRecovery = c.close > e9[last] && c.close > p.close;
    const retestDownRecovery = c.close < e9[last] && c.close < p.close;
    const retestLong = trendUp && retestUpZone && retestUpRecovery;
    const retestShort = trendDown && retestDownZone && retestDownRecovery;
    const retestDirection = trendUp ? 'LONG' : trendDown ? 'SHORT' : 'NEUTRAL';

    const recentCloses = closes.slice(last - 5, last);
    const fallingIntoTrend = recentCloses.filter((v, i) => i > 0 &&
      v < recentCloses[i - 1]).length >= 2;
    const risingIntoTrend = recentCloses.filter((v, i) => i > 0 &&
      v > recentCloses[i - 1]).length >= 2;
    const momentumLong = trendUp && fallingIntoTrend &&
      c.close > c.open && c.close > p.close && c.close > e21[last] &&
      rs[last] >= 45 && rs[last] <= 68;
    const momentumShort = trendDown && risingIntoTrend &&
      c.close < c.open && c.close < p.close && c.close < e21[last] &&
      rs[last] >= 32 && rs[last] <= 55;
    const momentumDirection = momentumLong ? 'LONG' : momentumShort ? 'SHORT' : 'NEUTRAL';

    const width = rangeHigh - rangeLow;
    const position = width > 0 ? (c.close - rangeLow) / width : 0.5;
    const rangeLong = position >= 0 && position <= 0.18 && rs[last] <= 40;
    const rangeShort = position >= 0.82 && position <= 1 && rs[last] >= 60;
    const rangeDirection = rangeLong ? 'LONG' : rangeShort ? 'SHORT' : 'NEUTRAL';

    const strategies = [
      make('Trend Following', trendDirection, [
        { label: 'Price and EMA 9/21/50 aligned', pass: trendUp || trendDown },
        { label: 'EMA 50 slope agrees', pass: trendUp ? ema50SlopeUp : trendDown ? ema50SlopeDown : false },
        { label: 'RSI in trend zone', pass: trendRsi },
        { label: 'MACD histogram confirms direction', pass: trendMacd }
      ], trendGate, trendGateReason),
      make('Breakout + Volume', breakoutDirection, [
        { label: 'Close crossed prior 20-candle boundary', pass: breakoutUp || breakoutDown },
        { label: 'Volume at least 1.4× prior average', pass: volumeRatio != null && volumeRatio >= 1.4 },
        { label: 'Close near candle extreme', pass: breakoutUp ? closeLocation >= 0.7 : breakoutDown ? closeLocation <= 0.3 : false }
      ], !regimeName || regimeName !== 'HIGH VOLATILITY', 'Regime blocks breakout review'),
      make('Trend Retest', retestDirection, [
        { label: 'Established EMA trend', pass: trendUp || trendDown },
        { label: 'Previous candle retested EMA 21 zone', pass: trendUp ? retestUpZone : trendDown ? retestDownZone : false },
        { label: 'Current close reclaimed trend direction', pass: trendUp ? retestUpRecovery : trendDown ? retestDownRecovery : false }
      ], trendUp ? longTrendAllowed : trendDown ? shortTrendAllowed : true,
        trendUp && !longTrendAllowed ? 'Regime is not trending up' :
        trendDown && !shortTrendAllowed ? 'Regime is not trending down' : null),
      make('Momentum Pullback', momentumDirection, [
        { label: 'Established EMA trend', pass: momentumLong || momentumShort },
        { label: 'Recent counter-trend pullback', pass: momentumLong ? fallingIntoTrend : momentumShort ? risingIntoTrend : false },
        { label: 'Reversal candle confirms direction', pass: momentumLong ? c.close > c.open && c.close > p.close : momentumShort ? c.close < c.open && c.close < p.close : false },
        { label: 'RSI remains in pullback zone', pass: momentumLong ? rs[last] >= 45 && rs[last] <= 68 : momentumShort ? rs[last] >= 32 && rs[last] <= 55 : false }
      ], momentumLong ? longTrendAllowed : momentumShort ? shortTrendAllowed : true,
        momentumLong && !longTrendAllowed ? 'Regime is not trending up' :
        momentumShort && !shortTrendAllowed ? 'Regime is not trending down' : null),
      make('Range Reversion', rangeDirection, [
        { label: 'Price near 20-candle range edge', pass: rangeLong || rangeShort },
        { label: 'RSI confirms stretched range position', pass: rangeLong ? rs[last] <= 40 : rangeShort ? rs[last] >= 60 : false },
        { label: 'Range regime is active', pass: rangeAllowed }
      ], rangeAllowed, 'Regime is not range-compatible')
    ];

    const rank = s => s.status.startsWith('WATCH') ? 2 : s.status === 'BLOCKED' ? 0 : 1;
    const bestSetup = strategies.filter(s => s.status.startsWith('WATCH'))
      .sort((a, b) => b.alignmentScore - a.alignmentScore)[0] || null;

    return {
      timeframe,
      status: volatilityBlocked ? 'HIGH VOLATILITY · SETUPS BLOCKED'
        : bestSetup ? 'WATCH-ONLY SETUP FOUND' : 'NO COMPLETE SETUP',
      regime: regimeName || 'UNAVAILABLE',
      metrics: {
        rsi: Number(rs[last].toFixed(1)),
        macdHistogram: Number(mh[last].toPrecision(6)),
        atrPct: Number((av[last] / c.close * 100).toFixed(3)),
        volumeRatio: volumeRatio == null ? null : Number(volumeRatio.toFixed(2)),
        rangePositionPct: Number((position * 100).toFixed(1))
      },
      strategies,
      bestSetup: bestSetup ? {
        name: bestSetup.name, direction: bestSetup.direction,
        alignmentScore: bestSetup.alignmentScore
      } : null,
      note: 'Alignment score measures how many written rules currently match. It is not a win probability. The latest feed candle may still be forming; candle-close confirmation is required. No orders are placed.'
    };
  }

  const api = Object.freeze({ evaluate });
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.KPrimeStrategies = api;
})();