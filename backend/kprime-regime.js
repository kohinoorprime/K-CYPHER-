(() => {
  'use strict';

  const finite = Number.isFinite;
  const mean = values => values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;

  function ema(values, period) {
    if (!Array.isArray(values) || values.length < period) return [];
    const alpha = 2 / (period + 1);
    const out = Array(values.length).fill(null);
    let seed = mean(values.slice(0, period));
    out[period - 1] = seed;
    for (let i = period; i < values.length; i += 1) {
      seed = values[i] * alpha + seed * (1 - alpha);
      out[i] = seed;
    }
    return out;
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function analyze(input) {
    const source = input && Array.isArray(input.candles) ? input.candles : [];
    const candles = source.slice(-160);
    if (candles.length < 60) {
      return {
        regime: 'DATA INSUFFICIENT', direction: 'NEUTRAL', confidence: 0,
        reason: 'At least 60 valid candles are required for a stable regime reading.',
        metrics: null, timeframe: input && input.timeframe || null
      };
    }

    const valid = candles.every(c => c &&
      finite(c.open) && finite(c.high) && finite(c.low) && finite(c.close) &&
      c.open > 0 && c.high >= c.low && c.high >= c.open &&
      c.high >= c.close && c.low <= c.open && c.low <= c.close);
    if (!valid) {
      return {
        regime: 'DATA INVALID', direction: 'NEUTRAL', confidence: 0,
        reason: 'One or more OHLC candles are invalid; regime classification was withheld.',
        metrics: null, timeframe: input && input.timeframe || null
      };
    }

    const closes = candles.map(c => c.close);
    const tr = candles.map((c, i) => {
      if (i === 0) return c.high - c.low;
      const prev = candles[i - 1].close;
      return Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
    });
    const atr = tr.map((_, i) => i < 13 ? null : mean(tr.slice(i - 13, i + 1)));
    const ema20 = ema(closes, 20);
    const ema50 = ema(closes, 50);
    const last = candles.length - 1;
    const currentAtr = atr[last];
    const currentClose = closes[last];
    const priorAtr = atr.slice(Math.max(13, last - 70), last - 13).filter(finite);
    const baselineAtr = median(priorAtr);
    const volatilityRatio = baselineAtr > 0 ? currentAtr / baselineAtr : null;
    const atrPct = currentAtr / currentClose * 100;
    const slopeLookback = 8;
    const slope = ema20[last] != null && ema20[last - slopeLookback] != null
      ? (ema20[last] - ema20[last - slopeLookback]) / currentAtr
      : 0;
    const spread = Math.abs(ema20[last] - ema50[last]) / currentAtr;
    const efficiencyLookback = 20;
    let path = 0;
    for (let i = last - efficiencyLookback + 1; i <= last; i += 1) {
      path += Math.abs(closes[i] - closes[i - 1]);
    }
    const efficiency = path > 0
      ? Math.abs(currentClose - closes[last - efficiencyLookback]) / path
      : 0;
    const alignedUp = currentClose > ema20[last] &&
      ema20[last] > ema50[last] && slope >= 0.08;
    const alignedDown = currentClose < ema20[last] &&
      ema20[last] < ema50[last] && slope <= -0.08;
    const trending = (alignedUp || alignedDown) && efficiency >= 0.28 && spread >= 0.3;
    const highVolatility = volatilityRatio != null && volatilityRatio >= 1.65;

    let regime = 'TRANSITION / MIXED';
    let direction = alignedUp ? 'UP' : alignedDown ? 'DOWN' : 'NEUTRAL';
    let reason = 'Trend and range measurements are not sufficiently aligned.';
    if (highVolatility) {
      regime = 'HIGH VOLATILITY';
      reason = 'Recent ATR is elevated versus its own trailing baseline; reduce confidence in ordinary setups.';
    } else if (trending) {
      regime = alignedUp ? 'TRENDING UP' : 'TRENDING DOWN';
      reason = alignedUp
        ? 'Price, EMA 20/50 structure and normalized EMA slope align upward with directional movement.'
        : 'Price, EMA 20/50 structure and normalized EMA slope align downward with directional movement.';
    } else if (efficiency <= 0.22 && spread <= 0.38) {
      regime = 'RANGE / SIDEWAYS';
      direction = 'NEUTRAL';
      reason = 'Directional efficiency and EMA separation are both low, consistent with choppy or range-bound conditions.';
    }

    const trendScore = Math.min(1, Math.max(0, efficiency / 0.55)) * 35 +
      Math.min(1, spread / 1.2) * 30 +
      Math.min(1, Math.abs(slope) / 0.5) * 25 +
      (alignedUp || alignedDown ? 10 : 0);
    const rangeScore = (1 - Math.min(1, efficiency / 0.5)) * 55 +
      (1 - Math.min(1, spread / 0.8)) * 45;
    const volatilityScore = volatilityRatio == null
      ? 0
      : Math.min(100, Math.max(0, (volatilityRatio - 1) * 100));
    let confidence = regime === 'HIGH VOLATILITY'
      ? Math.min(95, 55 + volatilityScore * 0.25)
      : regime === 'TRENDING UP' || regime === 'TRENDING DOWN'
        ? Math.min(95, Math.round(trendScore))
        : regime === 'RANGE / SIDEWAYS'
          ? Math.min(90, Math.round(rangeScore))
          : Math.min(65, Math.round(Math.max(trendScore, rangeScore) * 0.65));

    const breadth = input && finite(input.marketBreadth)
      ? Math.max(0, Math.min(100, input.marketBreadth))
      : null;
    const breadthContext = breadth == null ? 'UNAVAILABLE'
      : breadth >= 60 ? 'BROAD MARKET POSITIVE'
      : breadth <= 40 ? 'BROAD MARKET NEGATIVE'
      : 'BROAD MARKET MIXED';

    return {
      regime, direction, confidence,
      reason,
      timeframe: input && input.timeframe || null,
      breadthContext,
      metrics: {
        atrPct: Number(atrPct.toFixed(3)),
        volatilityRatio: volatilityRatio == null ? null : Number(volatilityRatio.toFixed(2)),
        emaSpreadAtr: Number(spread.toFixed(2)),
        ema20SlopeAtr: Number(slope.toFixed(2)),
        efficiency: Number(efficiency.toFixed(2)),
        marketBreadthPct: breadth == null ? null : Number(breadth.toFixed(1))
      },
      disclaimer: 'Descriptive classification only; not a forecast or trade instruction.'
    };
  }

  const api = Object.freeze({ analyze });
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.KPrimeRegime = api;
})();