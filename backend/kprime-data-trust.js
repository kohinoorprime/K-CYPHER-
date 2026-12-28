/* K-PRIME Data Trust Score.
 * Validates candle integrity, sequence continuity and freshness.
 * A blocked score is a hard guard for research/shadow promotion, not a market forecast.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeDataTrust = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const INTERVAL_MS = Object.freeze({
    "1m": 60_000, "5m": 300_000, "15m": 900_000,
    "1h": 3_600_000, "4h": 14_400_000, "1d": 86_400_000
  });
  const finite = Number.isFinite;

  function timeMs(value) {
    if (value == null || value === "") return null;
    const numeric = Number(value);
    if (!finite(numeric) || numeric < 0) return null;
    return numeric < 1e12 ? numeric * 1000 : numeric;
  }

  function analyze(input = {}) {
    const source = Array.isArray(input.candles) ? input.candles : [];
    const timeframe = input.timeframe;
    const step = INTERVAL_MS[timeframe];
    const nowMs = finite(input.asOfMs) ? input.asOfMs : Date.now();
    const reasons = [];
    const checks = [];
    let score = 100;
    let blocked = false;

    const add = (name, status, detail, penalty = 0, hardBlock = false) => {
      checks.push({ name, status, detail, penalty });
      if (penalty > 0) score -= penalty;
      if (hardBlock) blocked = true;
      if (status !== "PASS") reasons.push(detail);
    };

    if (!step) {
      add("timeframe", "BLOCKED", "Unknown timeframe; candle freshness cannot be checked.", 100, true);
    }
    if (!source.length) {
      add("candle availability", "BLOCKED", "No candles were supplied for validation.", 100, true);
      return result();
    }
    if (source.length < 35) {
      add("history depth", "WARNING", "Fewer than 35 candles are available; indicator warm-up may be incomplete.", 12);
    } else {
      add("history depth", "PASS", source.length + " candles available.");
    }

    let invalidCount = 0;
    const normalized = [];
    for (let i = 0; i < source.length; i += 1) {
      const c = source[i];
      const open = Number(c && c.open);
      const high = Number(c && c.high);
      const low = Number(c && c.low);
      const close = Number(c && c.close);
      const volume = Number(c && (c.volume == null ? 0 : c.volume));
      const timestamp = timeMs(c && (c.time ?? c.timestamp));
      const valid = [open, high, low, close, volume].every(finite) &&
        open > 0 && high > 0 && low > 0 && close > 0 && volume >= 0 &&
        high >= Math.max(open, close) && low <= Math.min(open, close) && high >= low;
      if (!valid) invalidCount += 1;
      normalized.push({ time: timestamp, valid });
    }
    if (invalidCount) {
      const pct = invalidCount / source.length * 100;
      add("OHLCV validity", "BLOCKED", invalidCount + " invalid candle(s) detected (" + pct.toFixed(2) + "%).", 100, true);
    } else {
      add("OHLCV validity", "PASS", "All candle OHLCV values are structurally valid.");
    }

    const times = normalized.map(c => c.time);
    const missingTimes = times.filter(t => t == null).length;
    if (missingTimes) {
      add("timestamps", "BLOCKED", missingTimes + " candle(s) have no valid timestamp; sequence and freshness cannot be verified.", 100, true);
    } else if (step) {
      let duplicateCount = 0;
      let outOfOrderCount = 0;
      let missingBars = 0;
      let irregularCount = 0;
      for (let i = 1; i < times.length; i += 1) {
        const diff = times[i] - times[i - 1];
        if (diff === 0) duplicateCount += 1;
        else if (diff < 0) outOfOrderCount += 1;
        else if (diff % step !== 0) irregularCount += 1;
        else if (diff > step) missingBars += Math.max(0, Math.round(diff / step) - 1);
      }
      if (duplicateCount || outOfOrderCount) {
        add("timestamp order", "BLOCKED",
          duplicateCount + " duplicate and " + outOfOrderCount + " out-of-order timestamp(s) detected.", 100, true);
      } else {
        add("timestamp order", "PASS", "Timestamps are strictly increasing with no duplicates.");
      }
      if (irregularCount) {
        add("interval alignment", "WARNING", irregularCount + " timestamp gap(s) do not align to the selected timeframe.", 12);
      } else {
        add("interval alignment", "PASS", "Candle timestamps align to " + timeframe + ".");
      }
      const expectedBars = times.length + missingBars;
      const gapPct = expectedBars > 0 ? missingBars / expectedBars * 100 : 0;
      if (missingBars) {
        const penalty = gapPct >= 5 ? 35 : gapPct >= 1 ? 18 : 8;
        add("missing candles", gapPct >= 5 ? "BLOCKED" : "WARNING",
          missingBars + " missing interval(s) detected (" + gapPct.toFixed(2) + "% of expected bars).",
          penalty, gapPct >= 5);
      } else {
        add("missing candles", "PASS", "No missing intervals detected.");
      }

      const lastTime = times[times.length - 1];
      const expectedLastOpen = Math.floor(nowMs / step) * step - step;
      const lagIntervals = Math.round((expectedLastOpen - lastTime) / step);
      if (lastTime > expectedLastOpen) {
        add("freshness", "BLOCKED", "Latest candle timestamp is ahead of the last fully closed interval.", 100, true);
      } else if (lagIntervals >= 2) {
        add("freshness", "BLOCKED", "Latest closed candle is " + lagIntervals + " intervals behind expectation.", 45, true);
      } else if (lagIntervals === 1) {
        add("freshness", "WARNING", "Latest closed candle is one interval behind expectation; check provider delay.", 15);
      } else {
        add("freshness", "PASS", "Latest candle matches the expected last fully closed interval.");
      }
    } else {
      add("timestamps", "PASS", "Timestamps are present; freshness needs a supported timeframe.");
    }

    const volumeSamples = source.map(c => Number(c && (c.volume == null ? 0 : c.volume)));
    const zeroVolumes = volumeSamples.filter(value => value === 0).length;
    const zeroPct = zeroVolumes / source.length * 100;
    if (zeroPct >= 95) {
      add("volume availability", "WARNING", "At least 95% of candles have zero volume; volume-based analysis may be unavailable.", 12);
    } else if (zeroPct > 20) {
      add("volume availability", "WARNING", zeroPct.toFixed(1) + "% of candles have zero volume.", 6);
    } else {
      add("volume availability", "PASS", "Volume is populated for most candles.");
    }

    if (input.truncated === true) {
      add("history coverage", "WARNING", "The requested historical window was truncated by the provider/page limit.", 4);
    } else {
      add("history coverage", "PASS", "No provider truncation was reported.");
    }
    if (!input.provider) {
      add("provider identity", "WARNING", "Provider identity was not supplied; source provenance is incomplete.", 8);
    } else {
      add("provider identity", "PASS", "Source provider: " + String(input.provider));
    }

    function result() {
      score = Math.max(0, Math.min(100, Math.round(score)));
      const hasWarning = checks.some(check => check.status === "WARNING");
      const status = blocked || score < 65 ? "BLOCKED" : hasWarning || score < 85 ? "WARNING" : "TRUSTED";
      return {
        ready: status !== "BLOCKED",
        score,
        status,
        candleCount: source.length,
        timeframe: timeframe || null,
        provider: input.provider || null,
        latestCandleTime: normalized.length ? normalized[normalized.length - 1].time : null,
        checks,
        reasons,
        disclaimer: "Data quality is a reliability check, not a prediction or guarantee of correct market data."
      };
    }
    return result();
  }

  return Object.freeze({ analyze, INTERVAL_MS });
});
