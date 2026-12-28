/* K-PRIME candlestick pattern recognition.
 * Detects completed candle formations from the supplied closed-candle window.
 * Pattern labels describe shapes/context; they are not trade signals or probabilities.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimePatterns = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const finite = Number.isFinite;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  function normalizeCandles(input) {
    if (!Array.isArray(input)) throw new TypeError("Candles must be an array");
    return input.map((raw, index) => {
      if (!raw || typeof raw !== "object") throw new TypeError("Invalid candle at index " + index);
      const c = {
        open: Number(raw.open ?? raw.o), high: Number(raw.high ?? raw.h),
        low: Number(raw.low ?? raw.l), close: Number(raw.close ?? raw.c),
        volume: Number(raw.volume ?? raw.v ?? 0),
        time: raw.time ?? raw.timestamp ?? null
      };
      if (![c.open,c.high,c.low,c.close,c.volume].every(finite) ||
          c.open <= 0 || c.high <= 0 || c.low <= 0 || c.close <= 0 || c.volume < 0 ||
          c.high < Math.max(c.open,c.close) || c.low > Math.min(c.open,c.close) || c.high < c.low) {
        throw new RangeError("Invalid OHLCV values at candle " + index);
      }
      return c;
    });
  }

  function metrics(c) {
    const range = c.high - c.low;
    const body = Math.abs(c.close - c.open);
    return {
      range, body,
      bodyPct: range > 0 ? body / range : 0,
      upper: c.high - Math.max(c.open,c.close),
      lower: Math.min(c.open,c.close) - c.low,
      bullish: c.close > c.open,
      bearish: c.close < c.open,
      midpoint: (c.open + c.close) / 2
    };
  }

  function trendBefore(candles, start, lookback) {
    const end = start - 1;
    const begin = Math.max(0, end - lookback);
    if (end <= begin) return "UNKNOWN";
    const first = candles[begin].close;
    const last = candles[end].close;
    const movement = (last - first) / first;
    if (movement > 0.002) return "UP";
    if (movement < -0.002) return "DOWN";
    return "SIDEWAYS";
  }

  function analyze(input = {}) {
    const candles = normalizeCandles(input.candles || []);
    const n = candles.length;
    if (n < 3) return {
      ready: false, status: "DATA INSUFFICIENT", patterns: [],
      reason: "At least 3 closed candles are required for multi-candle pattern checks."
    };

    const index = n - 1;
    const c = candles[index], p = candles[index - 1], p2 = candles[index - 2];
    const m = metrics(c), pm = metrics(p), p2m = metrics(p2);
    const context = trendBefore(candles, index, Number.isInteger(input.trendLookback) ? clamp(input.trendLookback,3,20) : 5);
    const tolerance = Math.max(c.close * 0.001, finite(input.equalHighLowTolerance) ? Math.max(0,input.equalHighLowTolerance) : 0);
    const patterns = [];
    const add = (id, name, type, start, description, contextRequired, contextMatched, confirmation) => {
      patterns.push({
        id, name, type, startIndex: start, endIndex: index,
        startTime: candles[start].time, endTime: c.time,
        context, contextRequired, contextMatched,
        status: contextRequired && !contextMatched ? "SHAPE ONLY · CONTEXT MISSING" : "FORMED",
        description, confirmation
      });
    };
    const inBody = (inner, outer) => Math.min(inner.open,inner.close) >= Math.min(outer.open,outer.close) &&
      Math.max(inner.open,inner.close) <= Math.max(outer.open,outer.close);

    // Single-candle indecision and wick formations.
    if (m.bodyPct <= 0.1) {
      if (m.lower >= m.range * 0.6 && m.upper <= m.range * 0.12) {
        add("dragonfly-doji","Dragonfly Doji","BULLISH_INDECISION",index,
          "Open and close are near the high with a long lower shadow.", "NONE", true,
          "Shape only; wait for follow-through and location context.");
      } else if (m.upper >= m.range * 0.6 && m.lower <= m.range * 0.12) {
        add("gravestone-doji","Gravestone Doji","BEARISH_INDECISION",index,
          "Open and close are near the low with a long upper shadow.", "NONE", true,
          "Shape only; wait for follow-through and location context.");
      } else if (m.upper >= m.range * 0.3 && m.lower >= m.range * 0.3) {
        add("long-legged-doji","Long-Legged Doji","INDECISION",index,
          "Very small real body with long shadows on both sides.", "NONE", true,
          "Indecision only; direction is not established.");
      } else {
        add("doji","Doji","INDECISION",index,
          "Open and close are very close relative to the candle range.", "NONE", true,
          "Indecision only; direction is not established.");
      }
    } else {
      if (m.bodyPct <= 0.3 && m.upper >= m.body && m.lower >= m.body) {
        add("spinning-top","Spinning Top","INDECISION",index,
          "Small real body with meaningful upper and lower shadows.", "NONE", true,
          "Indecision only; wait for a confirmed move.");
      }
      const hammerShape = m.lower >= Math.max(m.body * 2, m.range * 0.55) &&
        m.upper <= Math.max(m.body * 0.35, m.range * 0.08) &&
        Math.max(c.open,c.close) >= c.low + m.range * 0.62;
      const invertedShape = m.upper >= Math.max(m.body * 2, m.range * 0.55) &&
        m.lower <= Math.max(m.body * 0.35, m.range * 0.08) &&
        Math.max(c.open,c.close) >= c.low + m.range * 0.5;
      if (hammerShape) {
        if (context === "DOWN") add("hammer","Hammer","BULLISH_REVERSAL_SHAPE",index,
          "Long lower shadow after a falling sequence; a bullish close-context setup shape.", "DOWN", true,
          "A later bullish close is needed for follow-through.");
        else if (context === "UP") add("hanging-man","Hanging Man","BEARISH_REVERSAL_SHAPE",index,
          "Hammer-shaped candle after a rising sequence.", "UP", true,
          "A later bearish close is needed for confirmation.");
        else add("hammer-shape","Hammer Shape","NEUTRAL_SHAPE",index,
          "Hammer-like lower shadow, but the preceding trend is not directional.", "DIRECTIONAL", false,
          "Context is missing; do not infer a reversal.");
      }
      if (invertedShape) {
        if (context === "DOWN") add("inverted-hammer","Inverted Hammer","BULLISH_REVERSAL_SHAPE",index,
          "Long upper shadow after a falling sequence.", "DOWN", true,
          "A later bullish close is needed for follow-through.");
        else if (context === "UP") add("shooting-star","Shooting Star","BEARISH_REVERSAL_SHAPE",index,
          "Long upper shadow after a rising sequence.", "UP", true,
          "A later bearish close is needed for confirmation.");
        else add("inverted-hammer-shape","Inverted Hammer Shape","NEUTRAL_SHAPE",index,
          "Inverted-hammer-like shadow, but no directional context is established.", "DIRECTIONAL", false,
          "Context is missing; do not infer a reversal.");
      }
      if (m.bodyPct >= 0.9) {
        add("marubozu",m.upper <= m.range*0.04 && m.lower <= m.range*0.04 ? "Marubozu" : "Near Marubozu",
          m.bullish ? "BULLISH_MOMENTUM" : "BEARISH_MOMENTUM",index,
          "Large real body dominates the candle range.", "NONE", true,
          "A large candle can occur late in a move; check location and risk.");
      }
    }

    // Two-candle patterns.
    if (pm.bearish && m.bullish &&
        c.open <= p.close + tolerance && c.close >= p.open - tolerance &&
        m.body >= pm.body * 0.9) {
      add("bullish-engulfing","Bullish Engulfing","BULLISH_REVERSAL",index-1,
        "Bullish real body covers the preceding bearish real body.", "DOWN", context === "DOWN",
        "Pattern formed at the latest close; follow-through is not assumed.");
    }
    if (pm.bullish && m.bearish &&
        c.open >= p.close - tolerance && c.close <= p.open + tolerance &&
        m.body >= pm.body * 0.9) {
      add("bearish-engulfing","Bearish Engulfing","BEARISH_REVERSAL",index-1,
        "Bearish real body covers the preceding bullish real body.", "UP", context === "UP",
        "Pattern formed at the latest close; follow-through is not assumed.");
    }
    if (pm.bearish && m.bullish && c.open < p.low && c.close > pm.midpoint && c.close < p.open) {
      add("piercing-line","Piercing Line","BULLISH_REVERSAL",index-1,
        "Bullish candle opens below the prior low and closes above the prior body midpoint.", "DOWN", context === "DOWN",
        "Pattern formed; a later close above the pattern high adds confirmation.");
    }
    if (pm.bullish && m.bearish && c.open > p.high && c.close < pm.midpoint && c.close > p.open) {
      add("dark-cloud-cover","Dark Cloud Cover","BEARISH_REVERSAL",index-1,
        "Bearish candle opens above the prior high and closes below the prior body midpoint.", "UP", context === "UP",
        "Pattern formed; a later close below the pattern low adds confirmation.");
    }
    if (pm.bearish && m.bullish && inBody(c,p)) {
      add("bullish-harami","Bullish Harami","BULLISH_REVERSAL",index-1,
        "Small bullish real body is contained within the preceding bearish body.", "DOWN", context === "DOWN",
        "A later close above the mother candle is stronger confirmation.");
    }
    if (pm.bullish && m.bearish && inBody(c,p)) {
      add("bearish-harami","Bearish Harami","BEARISH_REVERSAL",index-1,
        "Small bearish real body is contained within the preceding bullish body.", "UP", context === "UP",
        "A later close below the mother candle is stronger confirmation.");
    }
    if (Math.abs(c.high-p.high) <= tolerance && m.upper > m.body && pm.upper > pm.body) {
      add("tweezer-top","Tweezer Top","BEARISH_REVERSAL",index-1,
        "Two adjacent candles test nearly the same high.", "UP", context === "UP",
        "A later close below the two-candle low adds confirmation.");
    }
    if (Math.abs(c.low-p.low) <= tolerance && m.lower > m.body && pm.lower > pm.body) {
      add("tweezer-bottom","Tweezer Bottom","BULLISH_REVERSAL",index-1,
        "Two adjacent candles test nearly the same low.", "DOWN", context === "DOWN",
        "A later close above the two-candle high adds confirmation.");
    }

    // Three-candle star and inside/outside sequences.
    if (n >= 3 && p2m.bearish && p2m.bodyPct >= 0.45 &&
        pm.bodyPct <= 0.3 && m.bullish && c.close > (p2.open+p2.close)/2) {
      add("morning-star","Morning Star","BULLISH_REVERSAL",index-2,
        "Large bearish candle, small indecision candle, then bullish close above the first body's midpoint.",
        "DOWN", context === "DOWN","Pattern formed; subsequent follow-through is not assumed.");
    }
    if (n >= 3 && p2m.bullish && p2m.bodyPct >= 0.45 &&
        pm.bodyPct <= 0.3 && m.bearish && c.close < (p2.open+p2.close)/2) {
      add("evening-star","Evening Star","BEARISH_REVERSAL",index-2,
        "Large bullish candle, small indecision candle, then bearish close below the first body's midpoint.",
        "UP", context === "UP","Pattern formed; subsequent follow-through is not assumed.");
    }
    if (pm.bearish && m.bullish && inBody(p,p2) === false && c.close > p.high && c.open > p.open) {
      // Not a formal pattern on its own; three-inside/outside are checked below.
    }

    if (n >= 3) {
      const first = metrics(p2), middle = pm, last = m;
      const bullishInside = p2m.bearish && inBody(p,p2) && m.bullish && c.close > p2.open;
      const bearishInside = p2m.bullish && inBody(p,p2) && m.bearish && c.close < p2.open;
      if (bullishInside) add("three-inside-up","Three Inside Up","BULLISH_REVERSAL",index-2,
        "Harami-like second candle followed by a bullish confirmation close.", "DOWN", context === "DOWN",
        "Third candle confirms the three-candle formation.");
      if (bearishInside) add("three-inside-down","Three Inside Down","BEARISH_REVERSAL",index-2,
        "Harami-like second candle followed by a bearish confirmation close.", "UP", context === "UP",
        "Third candle confirms the three-candle formation.");
      const bullishOutside = p2m.bearish && pm.bullish &&
        p.high >= p2.high && p.low <= p2.low && c.bullish && c.close > p.high;
      const bearishOutside = p2m.bullish && pm.bearish &&
        p.high >= p2.high && p.low <= p2.low && c.bearish && c.close < p.low;
      if (bullishOutside) add("three-outside-up","Three Outside Up","BULLISH_REVERSAL",index-2,
        "Bullish engulfing candle followed by a higher confirmation close.", "DOWN", context === "DOWN",
        "Third candle confirms the three-candle formation.");
      if (bearishOutside) add("three-outside-down","Three Outside Down","BEARISH_REVERSAL",index-2,
        "Bearish engulfing candle followed by a lower confirmation close.", "UP", context === "UP",
        "Third candle confirms the three-candle formation.");
    }

    // Three-soldier / three-crow sequence.
    if (n >= 3) {
      const a = candles[index-2], b = candles[index-1], d = candles[index];
      const am = metrics(a), bm = metrics(b), dm = metrics(d);
      if (am.bullish && bm.bullish && dm.bullish &&
          b.close > a.close && d.close > b.close &&
          b.open >= Math.min(a.open,a.close) && b.open <= a.close &&
          d.open >= Math.min(b.open,b.close) && d.open <= b.close &&
          am.bodyPct >= 0.45 && bm.bodyPct >= 0.45 && dm.bodyPct >= 0.45) {
        add("three-white-soldiers","Three White Soldiers","BULLISH_CONTINUATION",index-2,
          "Three consecutive strong bullish candles with rising closes and opens within prior bodies.",
          "DOWN_OR_BASE", context !== "UP","Check nearby resistance; a late sequence may be extended.");
      }
      if (am.bearish && bm.bearish && dm.bearish &&
          b.close < a.close && d.close < b.close &&
          b.open <= Math.max(a.open,a.close) && b.open >= a.close &&
          d.open <= Math.max(b.open,b.close) && d.open >= b.close &&
          am.bodyPct >= 0.45 && bm.bodyPct >= 0.45 && dm.bodyPct >= 0.45) {
        add("three-black-crows","Three Black Crows","BEARISH_CONTINUATION",index-2,
          "Three consecutive strong bearish candles with falling closes and opens within prior bodies.",
          "UP_OR_TOP", context !== "DOWN","Check nearby support; a late sequence may be extended.");
      }
    }

    // Five-candle rising/falling three methods.
    if (n >= 5) {
      const block = candles.slice(-5);
      const q = block.map(metrics);
      const first = block[0], last = block[4];
      const innerContained = block.slice(1,4).every(x => x.high < first.high && x.low > first.low);
      const innerPullback = block.slice(1,4).every((x,i) => metrics(x).body < q[0].body * 0.65) &&
        block[1].close <= first.close && block[3].close <= block[1].close + q[0].range * 0.25;
      if (q[0].bullish && q[0].bodyPct >= 0.55 && innerContained && innerPullback &&
          q[4].bullish && last.close > first.close) {
        add("rising-three-methods","Rising Three Methods","BULLISH_CONTINUATION",index-4,
          "Large bullish candle, three smaller contained pullback candles, then a bullish close above the first close.",
          "UP", context === "UP","Fifth candle completes the pattern; trend continuation is not guaranteed.");
      }
      const innerBearPullback = block.slice(1,4).every((x,i) => metrics(x).body < q[0].body * 0.65) &&
        block[1].close >= first.close && block[3].close >= block[1].close - q[0].range * 0.25;
      if (q[0].bearish && q[0].bodyPct >= 0.55 && innerContained && innerBearPullback &&
          q[4].bearish && last.close < first.close) {
        add("falling-three-methods","Falling Three Methods","BEARISH_CONTINUATION",index-4,
          "Large bearish candle, three smaller contained pullback candles, then a bearish close below the first close.",
          "DOWN", context === "DOWN","Fifth candle completes the pattern; trend continuation is not guaranteed.");
      }
    }

    patterns.sort((a,b) => a.startIndex-b.startIndex || a.id.localeCompare(b.id));
    return {
      ready: true,
      status: patterns.length ? "PATTERNS DETECTED" : "NO PATTERN ON LATEST CLOSED CANDLE",
      evaluatedCandleIndex: index,
      evaluatedCandleTime: c.time,
      candleCount: n,
      patterns,
      disclaimer: "A pattern is a historical candle-shape/context classification, not a prediction, probability or standalone trading instruction."
    };
  }

  return Object.freeze({ normalizeCandles, analyze });
});
