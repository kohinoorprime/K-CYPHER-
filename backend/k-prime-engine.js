/* K-PRIME Unified Signal Engine.
 * Pure, deterministic OHLCV analysis. Informational only; never places orders.
 * Confidence is a heuristic setup score, not a calibrated win probability.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeEngine = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const MIN_CANDLES = 35;
  const DEFAULTS = Object.freeze({
    signalThreshold: 35,
    volumeThreshold: 1.15,
    stopAtr: 1.5,
    target1Atr: 2,
    target2Atr: 3.5,
    holdingPeriod: 24
  });

  function normalizeCandles(input) {
    if (!Array.isArray(input)) throw new TypeError("Candles must be an array");
    return input.map((item, index) => {
      if (!item || typeof item !== "object") throw new TypeError("Invalid candle at index " + index);
      const open = Number(item.open ?? item.o);
      const high = Number(item.high ?? item.h);
      const low = Number(item.low ?? item.l);
      const close = Number(item.close ?? item.c);
      const volume = Number(item.volume ?? item.v ?? 0);
      if (![open, high, low, close, volume].every(Number.isFinite) ||
          open <= 0 || high <= 0 || low <= 0 || close <= 0 || volume < 0 ||
          high < Math.max(open, close) || low > Math.min(open, close) || high < low) {
        throw new RangeError("Invalid OHLCV values at candle " + index);
      }
      return {
        open, high, low, close, volume,
        time: item.time ?? item.timestamp ?? null
      };
    });
  }

  function ema(values, period) {
    if (!values.length) return [];
    const alpha = 2 / (period + 1);
    const output = [values[0]];
    for (let i = 1; i < values.length; i++) {
      output.push(values[i] * alpha + output[i - 1] * (1 - alpha));
    }
    return output;
  }

  function rsi(values, period) {
    if (values.length <= period) return null;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i++) {
      const change = values[i] - values[i - 1];
      if (change > 0) gain += change;
      else loss -= change;
    }
    let avgGain = gain / period, avgLoss = loss / period;
    for (let i = period + 1; i < values.length; i++) {
      const change = values[i] - values[i - 1];
      avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
    }
    if (avgGain === 0 && avgLoss === 0) return 50;
    if (avgLoss === 0) return 100;
    return 100 - 100 / (1 + avgGain / avgLoss);
  }

  function atr(candles, period) {
    const ranges = [];
    for (let i = 1; i < candles.length; i++) {
      const c = candles[i], previousClose = candles[i - 1].close;
      ranges.push(Math.max(c.high - c.low, Math.abs(c.high - previousClose), Math.abs(c.low - previousClose)));
    }
    const sample = ranges.slice(-period);
    return sample.length ? sample.reduce((sum, value) => sum + value, 0) / sample.length : null;
  }

  function vwap(candles) {
    let totalVolume = 0, totalValue = 0;
    for (const candle of candles) {
      if (!(candle.volume > 0)) continue;
      const typical = (candle.high + candle.low + candle.close) / 3;
      totalValue += typical * candle.volume;
      totalVolume += candle.volume;
    }
    return totalVolume > 0 ? totalValue / totalVolume : null;
  }

  function analyze(input, options) {
    const config = Object.assign({}, DEFAULTS, options || {});
    const candles = normalizeCandles(input);
    const count = candles.length;
    if (count < MIN_CANDLES) {
      return {
        ready: false, signal: "HOLD", confidence: 0, setupScore: 0,
        reason: "At least " + MIN_CANDLES + " candles are required.",
        candleCount: count, indicators: null, risk: null
      };
    }

    const closes = candles.map(c => c.close);
    const fast = ema(closes, 9);
    const slow = ema(closes, 21);
    const macdFast = ema(closes, 12);
    const macdSlow = ema(closes, 26);
    const macdLine = macdFast.map((value, i) => value - macdSlow[i]);
    const macdSignal = ema(macdLine, 9);
    const histogram = macdLine[count - 1] - macdSignal[count - 1];
    const currentRsi = rsi(closes, 14);
    const currentVwap = vwap(candles);
    const currentAtr = atr(candles, 14);
    const last = candles[count - 1];
    const previous = candles[count - 2];
    const priorVolumes = candles.slice(-21, -1).map(c => c.volume);
    const averageVolume = priorVolumes.length
      ? priorVolumes.reduce((sum, value) => sum + value, 0) / priorVolumes.length : 0;
    const volumeRatio = averageVolume > 0 ? last.volume / averageVolume : null;
    const momentumReference = closes[count - 6];
    const momentum = momentumReference > 0 ? (last.close / momentumReference - 1) * 100 : 0;

    let score = 0;
    const reasons = [];
    const votes = [];
    const addVote = (name, points, explanation) => {
      score += points;
      votes.push({ indicator: name, points });
      reasons.push(explanation);
    };

    if (fast[count - 1] > slow[count - 1]) addVote("EMA 9/21", 24, "EMA 9 is above EMA 21 (bullish trend).");
    else if (fast[count - 1] < slow[count - 1]) addVote("EMA 9/21", -24, "EMA 9 is below EMA 21 (bearish trend).");
    else reasons.push("EMA 9 and EMA 21 are aligned; no trend vote.");

    if (histogram > 0) addVote("MACD", 20, "MACD histogram is positive.");
    else if (histogram < 0) addVote("MACD", -20, "MACD histogram is negative.");
    else reasons.push("MACD histogram is flat.");

    if (currentRsi > 50 && currentRsi <= 70) addVote("RSI", 12, "RSI shows positive momentum without an extreme reading.");
    else if (currentRsi >= 30 && currentRsi < 50) addVote("RSI", -12, "RSI shows negative momentum without an extreme reading.");
    else reasons.push("RSI is neutral or at an extreme; no directional vote.");

    if (currentVwap !== null) {
      if (last.close > currentVwap) addVote("VWAP", 18, "Price is above the volume-weighted average price.");
      else if (last.close < currentVwap) addVote("VWAP", -18, "Price is below the volume-weighted average price.");
      else reasons.push("Price is at VWAP.");
    } else {
      reasons.push("VWAP is unavailable because candle volume is missing or zero.");
    }

    if (momentum > 0) addVote("Price momentum", 12, "Price is higher than it was five candles ago.");
    else if (momentum < 0) addVote("Price momentum", -12, "Price is lower than it was five candles ago.");

    if (volumeRatio !== null && volumeRatio >= config.volumeThreshold) {
      if (last.close > previous.close) addVote("Volume", 8, "Current volume is above its recent average and the candle is rising.");
      else if (last.close < previous.close) addVote("Volume", -8, "Current volume is above its recent average and the candle is falling.");
    } else {
      reasons.push("Volume does not confirm a directional move.");
    }

    let signal = score >= config.signalThreshold ? "BUY"
      : score <= -config.signalThreshold ? "SELL" : "HOLD";
    if (signal === "BUY" && currentRsi > 75) {
      signal = "HOLD";
      reasons.push("BUY setup held back because RSI is overbought.");
    }
    if (signal === "SELL" && currentRsi < 25) {
      signal = "HOLD";
      reasons.push("SELL setup held back because RSI is oversold.");
    }

    const confidence = signal === "HOLD" ? Math.min(69, Math.round(50 + Math.abs(score) * 0.2))
      : Math.min(95, Math.round(50 + Math.abs(score) * 0.45));
    const risk = signal === "HOLD" || !(currentAtr > 0) ? null : {
      entry: last.close,
      stopLoss: last.close + (signal === "BUY" ? -1 : 1) * currentAtr * config.stopAtr,
      target1: last.close + (signal === "BUY" ? 1 : -1) * currentAtr * config.target1Atr,
      target2: last.close + (signal === "BUY" ? 1 : -1) * currentAtr * config.target2Atr,
      riskReward1: config.target1Atr / config.stopAtr,
      riskReward2: config.target2Atr / config.stopAtr,
      atr: currentAtr
    };

    return {
      ready: true,
      signal,
      confidence,
      setupScore: score,
      candleCount: count,
      dataTimestamp: last.time,
      reasons,
      votes,
      indicators: {
        ema9: fast[count - 1],
        ema21: slow[count - 1],
        rsi14: currentRsi,
        macd: macdLine[count - 1],
        macdSignal: macdSignal[count - 1],
        macdHistogram: histogram,
        vwap: currentVwap,
        vwapMethod: "cumulative across supplied candle window (not session-reset)",
        atr14: currentAtr,
        volumeRatio,
        momentumPct: momentum
      },
      risk,
      disclaimer: "Heuristic market analysis only; confidence is not a calibrated probability. VWAP uses the supplied candle window, not a session reset. No order is placed."
    };
  }

  function backtest(input, options) {
    const config = Object.assign({}, DEFAULTS, options || {});
    const candles = normalizeCandles(input);
    const holdingPeriod = Math.max(1, Math.min(200, Math.floor(Number(config.holdingPeriod) || DEFAULTS.holdingPeriod)));
    const trades = [];
    let index = MIN_CANDLES - 1;
    while (index < candles.length - 1) {
      const result = analyze(candles.slice(0, index + 1), config);
      if (!result.ready || result.signal === "HOLD" || !result.risk) {
        index++;
        continue;
      }
      const direction = result.signal === "BUY" ? 1 : -1;
      const entryIndex = index + 1;
      const entryCandle = candles[entryIndex];
      const entry = entryCandle.open;
      const stopDistance = Math.abs(result.risk.entry - result.risk.stopLoss);
      const targetDistance = Math.abs(result.risk.target1 - result.risk.entry);
      if (!(entry > 0 && stopDistance > 0 && targetDistance > 0)) {
        index++;
        continue;
      }
      const stopLoss = entry - direction * stopDistance;
      const target1 = entry + direction * targetDistance;
      const end = Math.min(candles.length - 1, entryIndex + holdingPeriod - 1);
      let exit = candles[end].close, exitIndex = end, outcome = "TIMEOUT";
      for (let j = entryIndex; j <= end; j++) {
        const candle = candles[j];
        const stopHit = direction > 0 ? candle.low <= stopLoss : candle.high >= stopLoss;
        const targetHit = direction > 0 ? candle.high >= target1 : candle.low <= target1;
        if (stopHit) {
          exit = stopLoss; exitIndex = j; outcome = "LOSS"; break;
        }
        if (targetHit) {
          exit = target1; exitIndex = j; outcome = "WIN"; break;
        }
      }
      const rMultiple = direction * (exit - entry) / stopDistance;
      trades.push({
        signal: result.signal, signalIndex: index, entryIndex, exitIndex,
        entry, stopLoss, target1, exit, outcome,
        rMultiple: Number(rMultiple.toFixed(4)),
        barsHeld: exitIndex - entryIndex + 1
      });
      index = exitIndex + 1;
    }

    let equity = 0, peak = 0, maxDrawdownR = 0;
    let wins = 0, losses = 0, timeouts = 0, grossWins = 0, grossLosses = 0;
    for (const trade of trades) {
      equity += trade.rMultiple;
      peak = Math.max(peak, equity);
      maxDrawdownR = Math.max(maxDrawdownR, peak - equity);
      if (trade.outcome === "WIN") { wins++; grossWins += trade.rMultiple; }
      else if (trade.outcome === "LOSS") { losses++; grossLosses += Math.abs(trade.rMultiple); }
      else timeouts++;
    }
    const completed = wins + losses;
    return {
      trades,
      summary: {
        totalTrades: trades.length, wins, losses, timeouts,
        winRatePct: completed ? Number((wins / completed * 100).toFixed(2)) : null,
        netR: Number(equity.toFixed(4)),
        profitFactor: grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(3)) : (grossWins > 0 ? null : 0),
        maxDrawdownR: Number(maxDrawdownR.toFixed(4)),
        holdingPeriod,
        assumptions: ["Signals are evaluated using candles available at that time.", "Entries use the next candle open.", "If stop and target both occur in one candle, stop-loss is assumed first.", "Fees, spread and slippage are not included."]
      }
    };
  }

  return Object.freeze({ analyze, backtest, ema, rsi, vwap, atr, MIN_CANDLES });
});
