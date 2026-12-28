/* K-PRIME shared indicator library.
 * Pure OHLCV calculations. Series are aligned to input candles; warm-up slots are null.
 * VWAP is cumulative over the supplied candle window, not exchange-session reset.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeIndicators = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const finite = Number.isFinite;
  const mean = values => values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
  const blank = length => Array(length).fill(null);

  function normalizeCandles(input) {
    if (!Array.isArray(input)) throw new TypeError("Candles must be an array");
    return input.map((item, index) => {
      if (!item || typeof item !== "object") throw new TypeError("Invalid candle at index " + index);
      const candle = {
        open: Number(item.open ?? item.o),
        high: Number(item.high ?? item.h),
        low: Number(item.low ?? item.l),
        close: Number(item.close ?? item.c),
        volume: Number(item.volume ?? item.v ?? 0),
        time: item.time ?? item.timestamp ?? null
      };
      if (![candle.open, candle.high, candle.low, candle.close, candle.volume].every(finite) ||
          candle.open <= 0 || candle.high <= 0 || candle.low <= 0 || candle.close <= 0 ||
          candle.volume < 0 || candle.high < Math.max(candle.open, candle.close) ||
          candle.low > Math.min(candle.open, candle.close) || candle.high < candle.low) {
        throw new RangeError("Invalid OHLCV values at candle " + index);
      }
      return candle;
    });
  }

  function sma(values, period) {
    const out = blank(values.length);
    if (!Number.isInteger(period) || period < 1) throw new RangeError("Period must be a positive integer");
    let sum = 0;
    for (let i = 0; i < values.length; i += 1) {
      if (!finite(values[i])) continue;
      sum += values[i];
      if (i >= period && finite(values[i - period])) sum -= values[i - period];
      if (i >= period - 1) {
        const sample = values.slice(i - period + 1, i + 1);
        if (sample.every(finite)) out[i] = sum / period;
      }
    }
    return out;
  }

  function ema(values, period) {
    const out = blank(values.length);
    if (!Number.isInteger(period) || period < 1) throw new RangeError("Period must be a positive integer");
    if (values.length < period) return out;
    let seed = mean(values.slice(0, period));
    if (!finite(seed)) return out;
    out[period - 1] = seed;
    const alpha = 2 / (period + 1);
    for (let i = period; i < values.length; i += 1) {
      if (!finite(values[i])) continue;
      seed = values[i] * alpha + seed * (1 - alpha);
      out[i] = seed;
    }
    return out;
  }

  function wma(values, period) {
    const out = blank(values.length);
    const denominator = period * (period + 1) / 2;
    for (let i = period - 1; i < values.length; i += 1) {
      const sample = values.slice(i - period + 1, i + 1);
      if (!sample.every(finite)) continue;
      out[i] = sample.reduce((sum, value, index) => sum + value * (index + 1), 0) / denominator;
    }
    return out;
  }

  function rsi(values, period) {
    const out = blank(values.length);
    if (values.length <= period) return out;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i += 1) {
      const change = values[i] - values[i - 1];
      gain += Math.max(change, 0);
      loss += Math.max(-change, 0);
    }
    let avgGain = gain / period, avgLoss = loss / period;
    const value = () => avgLoss === 0 ? (avgGain === 0 ? 50 : 100)
      : 100 - 100 / (1 + avgGain / avgLoss);
    out[period] = value();
    for (let i = period + 1; i < values.length; i += 1) {
      const change = values[i] - values[i - 1];
      avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
      out[i] = value();
    }
    return out;
  }

  function trueRanges(candles) {
    return candles.map((c, i) => {
      if (i === 0) return c.high - c.low;
      const previous = candles[i - 1].close;
      return Math.max(c.high - c.low, Math.abs(c.high - previous), Math.abs(c.low - previous));
    });
  }

  function wilder(values, period) {
    const out = blank(values.length);
    if (values.length < period) return out;
    let current = mean(values.slice(0, period));
    out[period - 1] = current;
    for (let i = period; i < values.length; i += 1) {
      current = (current * (period - 1) + values[i]) / period;
      out[i] = current;
    }
    return out;
  }

  function atr(candles, period) {
    return wilder(trueRanges(candles), period);
  }

  function macd(values, fastPeriod, slowPeriod, signalPeriod) {
    const fast = ema(values, fastPeriod);
    const slow = ema(values, slowPeriod);
    const line = values.map((_, i) => finite(fast[i]) && finite(slow[i]) ? fast[i] - slow[i] : null);
    const first = line.findIndex(finite);
    const validLine = line.slice(first).filter(finite);
    const signalValues = ema(validLine, signalPeriod);
    const signal = blank(values.length);
    for (let i = 0; i < signalValues.length; i += 1) {
      if (finite(signalValues[i])) signal[first + i] = signalValues[i];
    }
    const histogram = line.map((value, i) =>
      finite(value) && finite(signal[i]) ? value - signal[i] : null);
    return { line, signal, histogram };
  }

  function bollinger(values, period, multiplier) {
    const middle = sma(values, period);
    const upper = blank(values.length), lower = blank(values.length);
    const width = blank(values.length), percentB = blank(values.length);
    for (let i = period - 1; i < values.length; i += 1) {
      if (!finite(middle[i])) continue;
      const sample = values.slice(i - period + 1, i + 1);
      const variance = mean(sample.map(value => (value - middle[i]) ** 2));
      const deviation = Math.sqrt(variance);
      upper[i] = middle[i] + multiplier * deviation;
      lower[i] = middle[i] - multiplier * deviation;
      width[i] = middle[i] !== 0 ? (upper[i] - lower[i]) / middle[i] : null;
      percentB[i] = upper[i] !== lower[i] ? (values[i] - lower[i]) / (upper[i] - lower[i]) : 0.5;
    }
    return { middle, upper, lower, width, percentB };
  }

  function stochasticRsi(rsiSeries, period, smoothK, smoothD) {
    const raw = blank(rsiSeries.length);
    for (let i = period - 1; i < rsiSeries.length; i += 1) {
      const sample = rsiSeries.slice(i - period + 1, i + 1);
      if (!sample.every(finite)) continue;
      const low = Math.min(...sample), high = Math.max(...sample);
      raw[i] = high === low ? 0.5 : (rsiSeries[i] - low) / (high - low);
    }
    return { k: sma(raw, smoothK).map(value => finite(value) ? value * 100 : null),
      d: sma(sma(raw, smoothK), smoothD).map(value => finite(value) ? value * 100 : null) };
  }

  function adx(candles, period) {
    const length = candles.length;
    const tr = trueRanges(candles);
    const plusDm = blank(length), minusDm = blank(length);
    plusDm[0] = 0; minusDm[0] = 0;
    for (let i = 1; i < length; i += 1) {
      const up = candles[i].high - candles[i - 1].high;
      const down = candles[i - 1].low - candles[i].low;
      plusDm[i] = up > down && up > 0 ? up : 0;
      minusDm[i] = down > up && down > 0 ? down : 0;
    }
    const smoothTr = wilder(tr, period);
    const smoothPlus = wilder(plusDm, period);
    const smoothMinus = wilder(minusDm, period);
    const plusDi = blank(length), minusDi = blank(length), dx = blank(length);
    for (let i = 0; i < length; i += 1) {
      if (smoothTr[i] > 0) {
        plusDi[i] = 100 * smoothPlus[i] / smoothTr[i];
        minusDi[i] = 100 * smoothMinus[i] / smoothTr[i];
        const total = plusDi[i] + minusDi[i];
        dx[i] = total > 0 ? 100 * Math.abs(plusDi[i] - minusDi[i]) / total : 0;
      }
    }
    const first = dx.findIndex(finite);
    const dxTail = dx.slice(first);
    const adxTail = wilder(dxTail, period);
    const adxValues = blank(length);
    for (let i = 0; i < adxTail.length; i += 1) {
      if (finite(adxTail[i])) adxValues[first + i] = adxTail[i];
    }
    return { adx: adxValues, plusDi, minusDi };
  }

  function obv(candles) {
    const out = blank(candles.length);
    if (!candles.length) return out;
    out[0] = 0;
    for (let i = 1; i < candles.length; i += 1) {
      out[i] = out[i - 1];
      if (candles[i].close > candles[i - 1].close) out[i] += candles[i].volume;
      else if (candles[i].close < candles[i - 1].close) out[i] -= candles[i].volume;
    }
    return out;
  }

  function cci(candles, period) {
    const typical = candles.map(c => (c.high + c.low + c.close) / 3);
    const average = sma(typical, period);
    const out = blank(candles.length);
    for (let i = period - 1; i < candles.length; i += 1) {
      const sample = typical.slice(i - period + 1, i + 1);
      const deviation = mean(sample.map(value => Math.abs(value - average[i])));
      out[i] = deviation > 0 ? (typical[i] - average[i]) / (0.015 * deviation) : 0;
    }
    return out;
  }

  function mfi(candles, period) {
    const out = blank(candles.length);
    const typical = candles.map(c => (c.high + c.low + c.close) / 3);
    const flow = typical.map((value, i) => value * candles[i].volume);
    for (let i = period; i < candles.length; i += 1) {
      let positive = 0, negative = 0;
      for (let j = i - period + 1; j <= i; j += 1) {
        if (typical[j] > typical[j - 1]) positive += flow[j];
        else if (typical[j] < typical[j - 1]) negative += flow[j];
      }
      out[i] = negative === 0 ? (positive === 0 ? 50 : 100)
        : 100 - 100 / (1 + positive / negative);
    }
    return out;
  }

  function roc(values, period) {
    const out = blank(values.length);
    for (let i = period; i < values.length; i += 1) {
      out[i] = values[i - period] !== 0
        ? (values[i] / values[i - period] - 1) * 100 : null;
    }
    return out;
  }

  function williamsR(candles, period) {
    const out = blank(candles.length);
    for (let i = period - 1; i < candles.length; i += 1) {
      const sample = candles.slice(i - period + 1, i + 1);
      const high = Math.max(...sample.map(c => c.high));
      const low = Math.min(...sample.map(c => c.low));
      out[i] = high === low ? -50 : -100 * (high - candles[i].close) / (high - low);
    }
    return out;
  }

  function vwap(candles) {
    const out = blank(candles.length);
    let volume = 0, value = 0;
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      if (c.volume > 0) {
        value += ((c.high + c.low + c.close) / 3) * c.volume;
        volume += c.volume;
      }
      out[i] = volume > 0 ? value / volume : null;
    }
    return out;
  }

  function parabolicSar(candles, step, maximum) {
    const out = blank(candles.length);
    if (candles.length < 3) return out;
    let rising = candles[1].close >= candles[0].close;
    let extreme = rising ? Math.max(candles[0].high, candles[1].high)
      : Math.min(candles[0].low, candles[1].low);
    let sar = rising ? Math.min(candles[0].low, candles[1].low)
      : Math.max(candles[0].high, candles[1].high);
    let acceleration = step;
    out[1] = sar;
    for (let i = 2; i < candles.length; i += 1) {
      sar = sar + acceleration * (extreme - sar);
      if (rising) {
        sar = Math.min(sar, candles[i - 1].low, candles[i - 2].low);
        if (candles[i].low < sar) {
          rising = false; sar = extreme; extreme = candles[i].low; acceleration = step;
        } else if (candles[i].high > extreme) {
          extreme = candles[i].high; acceleration = Math.min(maximum, acceleration + step);
        }
      } else {
        sar = Math.max(sar, candles[i - 1].high, candles[i - 2].high);
        if (candles[i].high > sar) {
          rising = true; sar = extreme; extreme = candles[i].high; acceleration = step;
        } else if (candles[i].low < extreme) {
          extreme = candles[i].low; acceleration = Math.min(maximum, acceleration + step);
        }
      }
      out[i] = sar;
    }
    return out;
  }

  function highestLowest(candles, period, endIndex) {
    const start = endIndex - period + 1;
    const sample = candles.slice(start, endIndex + 1);
    return {
      high: Math.max(...sample.map(c => c.high)),
      low: Math.min(...sample.map(c => c.low))
    };
  }

  function ichimoku(candles) {
    const length = candles.length;
    const tenkan = blank(length), kijun = blank(length);
    const spanA = blank(length), spanB = blank(length), chikou = blank(length);
    for (let i = 0; i < length; i += 1) {
      if (i >= 8) {
        const range = highestLowest(candles, 9, i);
        tenkan[i] = (range.high + range.low) / 2;
      }
      if (i >= 25) {
        const range = highestLowest(candles, 26, i);
        kijun[i] = (range.high + range.low) / 2;
      }
      if (finite(tenkan[i]) && finite(kijun[i])) spanA[i] = (tenkan[i] + kijun[i]) / 2;
      if (i >= 51) {
        const range = highestLowest(candles, 52, i);
        spanB[i] = (range.high + range.low) / 2;
      }
      if (i + 26 < length) chikou[i + 26] = candles[i].close;
    }
    return { tenkan, kijun, spanA, spanB, chikou,
      note: "Leading spans are indexed at calculation candle; chart renderers may visually offset them forward 26 bars." };
  }

  function keltner(candles, period, multiplier) {
    const middle = ema(candles.map(c => c.close), period);
    const range = atr(candles, period);
    return {
      middle,
      upper: middle.map((value, i) => finite(value) && finite(range[i]) ? value + multiplier * range[i] : null),
      lower: middle.map((value, i) => finite(value) && finite(range[i]) ? value - multiplier * range[i] : null)
    };
  }

  function donchian(candles, period) {
    const upper = blank(candles.length), lower = blank(candles.length), middle = blank(candles.length);
    for (let i = period - 1; i < candles.length; i += 1) {
      const range = highestLowest(candles, period, i);
      upper[i] = range.high; lower[i] = range.low; middle[i] = (range.high + range.low) / 2;
    }
    return { upper, lower, middle };
  }

  function supertrend(candles, period, multiplier) {
    const ranges = atr(candles, period);
    const upper = blank(candles.length), lower = blank(candles.length);
    const line = blank(candles.length), direction = blank(candles.length);
    for (let i = 0; i < candles.length; i += 1) {
      if (!finite(ranges[i])) continue;
      const midpoint = (candles[i].high + candles[i].low) / 2;
      const basicUpper = midpoint + multiplier * ranges[i];
      const basicLower = midpoint - multiplier * ranges[i];
      if (i === 0 || !finite(upper[i - 1])) {
        upper[i] = basicUpper; lower[i] = basicLower;
        direction[i] = candles[i].close >= midpoint ? 1 : -1;
      } else {
        upper[i] = basicUpper < upper[i - 1] || candles[i - 1].close > upper[i - 1]
          ? basicUpper : upper[i - 1];
        lower[i] = basicLower > lower[i - 1] || candles[i - 1].close < lower[i - 1]
          ? basicLower : lower[i - 1];
        direction[i] = direction[i - 1];
        if (direction[i] > 0 && candles[i].close < lower[i]) direction[i] = -1;
        else if (direction[i] < 0 && candles[i].close > upper[i]) direction[i] = 1;
      }
      line[i] = direction[i] > 0 ? lower[i] : upper[i];
    }
    return { line, direction, upper, lower };
  }

  function aroon(candles, period) {
    const up = blank(candles.length), down = blank(candles.length);
    for (let i = period - 1; i < candles.length; i += 1) {
      let highIndex = 0, lowIndex = 0;
      for (let j = 1; j < period; j += 1) {
        const current = candles[i - period + 1 + j];
        const bestHigh = candles[i - period + 1 + highIndex];
        const bestLow = candles[i - period + 1 + lowIndex];
        if (current.high >= bestHigh.high) highIndex = j;
        if (current.low <= bestLow.low) lowIndex = j;
      }
      up[i] = 100 * (highIndex + 1) / period;
      down[i] = 100 * (lowIndex + 1) / period;
    }
    return { up, down };
  }

  function cmf(candles, period) {
    const out = blank(candles.length);
    const moneyVolume = candles.map(c => {
      const range = c.high - c.low;
      const multiplier = range > 0 ? ((c.close - c.low) - (c.high - c.close)) / range : 0;
      return multiplier * c.volume;
    });
    for (let i = period - 1; i < candles.length; i += 1) {
      const flow = moneyVolume.slice(i - period + 1, i + 1).reduce((sum, value) => sum + value, 0);
      const volume = candles.slice(i - period + 1, i + 1).reduce((sum, c) => sum + c.volume, 0);
      out[i] = volume > 0 ? flow / volume : null;
    }
    return out;
  }

  function calculate(input, options) {
    const candles = normalizeCandles(input);
    const cfg = Object.assign({
      sma: [20, 50, 100, 200],
      ema: [9, 21, 50, 100, 200],
      rsiPeriod: 14,
      atrPeriod: 14,
      macdFast: 12, macdSlow: 26, macdSignal: 9,
      bollingerPeriod: 20, bollingerMultiplier: 2,
      stochRsiPeriod: 14, stochSmoothK: 3, stochSmoothD: 3,
      adxPeriod: 14, cciPeriod: 20, mfiPeriod: 14, rocPeriod: 12,
      williamsPeriod: 14, psarStep: 0.02, psarMax: 0.2,
      keltnerPeriod: 20, keltnerMultiplier: 2,
      donchianPeriod: 20, supertrendPeriod: 10, supertrendMultiplier: 3,
      aroonPeriod: 25, cmfPeriod: 20
    }, options || {});
    const close = candles.map(c => c.close);
    const rsiSeries = rsi(close, cfg.rsiPeriod);
    const adxSeries = adx(candles, cfg.adxPeriod);
    const macdSeries = macd(close, cfg.macdFast, cfg.macdSlow, cfg.macdSignal);
    const bollingerSeries = bollinger(close, cfg.bollingerPeriod, cfg.bollingerMultiplier);
    const result = {
      ready: candles.length >= 35,
      candleCount: candles.length,
      dataTimestamp: candles.length ? candles[candles.length - 1].time : null,
      parameters: cfg,
      series: {
        sma: Object.fromEntries(cfg.sma.map(period => [String(period), sma(close, period)])),
        ema: Object.fromEntries(cfg.ema.map(period => [String(period), ema(close, period)])),
        wma20: wma(close, 20),
        rsi: rsiSeries,
        macd: macdSeries,
        atr: atr(candles, cfg.atrPeriod),
        bollinger: bollingerSeries,
        stochRsi: stochasticRsi(rsiSeries, cfg.stochRsiPeriod, cfg.stochSmoothK, cfg.stochSmoothD),
        adx: adxSeries,
        obv: obv(candles),
        cci: cci(candles, cfg.cciPeriod),
        mfi: mfi(candles, cfg.mfiPeriod),
        roc: roc(close, cfg.rocPeriod),
        williamsR: williamsR(candles, cfg.williamsPeriod),
        vwap: vwap(candles),
        parabolicSar: parabolicSar(candles, cfg.psarStep, cfg.psarMax),
        ichimoku: ichimoku(candles),
        keltner: keltner(candles, cfg.keltnerPeriod, cfg.keltnerMultiplier),
        donchian: donchian(candles, cfg.donchianPeriod),
        supertrend: supertrend(candles, cfg.supertrendPeriod, cfg.supertrendMultiplier),
        aroon: aroon(candles, cfg.aroonPeriod),
        cmf: cmf(candles, cfg.cmfPeriod)
      },
      disclaimer: "Technical indicators describe historical price/volume. They are not standalone trade instructions or win probabilities."
    };
    const index = candles.length - 1;
    const latest = {};
    function pick(path, series) { latest[path] = series && finite(series[index]) ? series[index] : null; }
    for (const [period, values] of Object.entries(result.series.sma)) pick("sma" + period, values);
    for (const [period, values] of Object.entries(result.series.ema)) pick("ema" + period, values);
    pick("wma20", result.series.wma20);
    pick("rsi", result.series.rsi);
    pick("macd", result.series.macd.line);
    pick("macdSignal", result.series.macd.signal);
    pick("macdHistogram", result.series.macd.histogram);
    pick("atr", result.series.atr);
    pick("bollingerUpper", result.series.bollinger.upper);
    pick("bollingerMiddle", result.series.bollinger.middle);
    pick("bollingerLower", result.series.bollinger.lower);
    pick("stochRsiK", result.series.stochRsi.k);
    pick("stochRsiD", result.series.stochRsi.d);
    pick("adx", result.series.adx.adx);
    pick("plusDi", result.series.adx.plusDi);
    pick("minusDi", result.series.adx.minusDi);
    pick("obv", result.series.obv);
    pick("cci", result.series.cci);
    pick("mfi", result.series.mfi);
    pick("roc", result.series.roc);
    pick("williamsR", result.series.williamsR);
    pick("vwap", result.series.vwap);
    pick("parabolicSar", result.series.parabolicSar);
    pick("ichimokuTenkan", result.series.ichimoku.tenkan);
    pick("ichimokuKijun", result.series.ichimoku.kijun);
    pick("ichimokuSpanA", result.series.ichimoku.spanA);
    pick("ichimokuSpanB", result.series.ichimoku.spanB);
    pick("keltnerUpper", result.series.keltner.upper);
    pick("keltnerMiddle", result.series.keltner.middle);
    pick("keltnerLower", result.series.keltner.lower);
    pick("donchianUpper", result.series.donchian.upper);
    pick("donchianMiddle", result.series.donchian.middle);
    pick("donchianLower", result.series.donchian.lower);
    pick("supertrend", result.series.supertrend.line);
    pick("supertrendDirection", result.series.supertrend.direction);
    pick("aroonUp", result.series.aroon.up);
    pick("aroonDown", result.series.aroon.down);
    pick("cmf", result.series.cmf);
    result.latest = latest;
    return result;
  }

  return Object.freeze({ normalizeCandles, calculate });
});
