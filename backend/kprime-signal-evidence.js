/* K-PRIME Signal Evidence Card.
 * Explains the inputs behind an existing analysis; does not create a trading signal.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KPrimeSignalEvidence = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const finite = Number.isFinite;
  const direction = value => value === "BUY" || value === "LONG" || value === "UP" || value === 1 ? 1
    : value === "SELL" || value === "SHORT" || value === "DOWN" || value === -1 ? -1 : 0;

  function build(input = {}) {
    const rawSignal = input.signal && input.signal.signal
      ? input.signal.signal : String(input.signal || "HOLD");
    const side = direction(rawSignal);
    const indicators = input.indicators || {};
    const regime = input.regime || {};
    const trust = input.trust || { status: "UNAVAILABLE", score: null, ready: false };
    const support = [];
    const conflict = [];
    const neutral = [];
    const add = (value, list) => list.push(value);

    const emaFast = indicators.ema9;
    const emaSlow = indicators.ema21;
    if (finite(emaFast) && finite(emaSlow)) {
      const aligned = Math.sign(emaFast - emaSlow);
      if (aligned === side && side !== 0) add("EMA 9/21 alignment supports " + rawSignal + ".", support);
      else if (aligned === -side && side !== 0) add("EMA 9/21 alignment opposes " + rawSignal + ".", conflict);
      else add("EMA 9/21 are flat or the signal is HOLD.", neutral);
    } else add("EMA 9/21 values are unavailable.", neutral);

    const rsi = indicators.rsi14 ?? indicators.rsi;
    if (finite(rsi)) {
      if ((side > 0 && rsi >= 50 && rsi <= 70) || (side < 0 && rsi >= 30 && rsi <= 50)) {
        add("RSI " + rsi.toFixed(1) + " is aligned with the signal direction.", support);
      } else if ((side > 0 && rsi < 45) || (side < 0 && rsi > 55)) {
        add("RSI " + rsi.toFixed(1) + " points against the signal direction.", conflict);
      } else add("RSI " + rsi.toFixed(1) + " is neutral or stretched; it is not counted as confirmation.", neutral);
    } else add("RSI reading is unavailable.", neutral);

    const macd = indicators.macdHistogram;
    if (finite(macd)) {
      if (Math.sign(macd) === side && side !== 0) add("MACD histogram agrees with " + rawSignal + ".", support);
      else if (Math.sign(macd) === -side && side !== 0) add("MACD histogram conflicts with " + rawSignal + ".", conflict);
      else add("MACD histogram is flat or signal is HOLD.", neutral);
    } else add("MACD histogram is unavailable.", neutral);

    const price = finite(input.price) ? input.price : null;
    const vwap = indicators.vwap;
    if (price && finite(vwap)) {
      if ((side > 0 && price > vwap) || (side < 0 && price < vwap)) add("Price is on the signal side of VWAP.", support);
      else if ((side > 0 && price < vwap) || (side < 0 && price > vwap)) add("Price is on the opposing side of VWAP.", conflict);
      else add("Price is at VWAP.", neutral);
    } else add("Price/VWAP comparison is unavailable.", neutral);

    const regimeDirection = direction(regime.direction);
    if (regimeDirection === side && side !== 0) add("Market regime direction agrees with the signal.", support);
    else if (regimeDirection === -side && side !== 0) add("Market regime direction conflicts with the signal.", conflict);
    else add("Market regime is neutral, mixed or unavailable.", neutral);

    const strategyDirection = direction(input.strategy && input.strategy.direction);
    if (strategyDirection === side && side !== 0) add("Best strategy watch agrees with the core signal.", support);
    else if (strategyDirection === -side && side !== 0) add("Best strategy watch conflicts with the core signal.", conflict);
    else add("No matching strategy watch is currently confirmed.", neutral);

    const risk = input.signal && input.signal.risk ? input.signal.risk : input.risk || null;
    if (risk && finite(risk.entry) && finite(risk.stopLoss) && finite(risk.target1)) {
      add("Risk levels are available: entry, stop and first target.", support);
    } else {
      add("No complete stop/target plan is available for this signal.", neutral);
    }

    const trustStatus = trust.status || "UNAVAILABLE";
    const blocked = trust.ready === false || trustStatus === "BLOCKED";
    const effectiveSignal = blocked ? "HOLD" : rawSignal;
    const status = blocked ? "BLOCKED BY DATA QUALITY"
      : trustStatus === "WARNING" ? "CAUTION · DATA WARNING"
      : rawSignal === "HOLD" ? "NO DIRECTIONAL SIGNAL" : "EVIDENCE REVIEW";
    return {
      rawSignal,
      effectiveSignal,
      status,
      publishable: !blocked,
      support,
      conflict,
      neutral,
      supportCount: support.length,
      conflictCount: conflict.length,
      neutralCount: neutral.length,
      trust: { status: trustStatus, score: finite(trust.score) ? trust.score : null },
      regime: regime.regime || "UNAVAILABLE",
      timeframe: input.timeframe || signalTimeframe(input.signal) || null,
      timestamp: input.timestamp ?? (input.signal && input.signal.dataTimestamp) ?? null,
      risk,
      disclaimer: "Evidence lists explain rule alignment; they are not probabilities, guarantees or independent trade instructions."
    };
  }

  function signalTimeframe(signal) {
    return signal && signal.timeframe ? signal.timeframe : null;
  }

  return Object.freeze({ build });
});
