(() => {
  'use strict';

  function finitePositive(value) {
    return Number.isFinite(value) && value > 0;
  }

  function simulateTrade(options) {
    if (!options || !Array.isArray(options.candles)) return null;

    const {
      candles,
      entryIndex,
      direction,
      entryPrice,
      stopLoss,
      takeProfit,
      maxHoldBars = 24,
      feeBpsPerSide = 10,
      slippageBpsPerSide = 5
    } = options;

    if (!Number.isInteger(entryIndex) || entryIndex < 0 ||
        (direction !== 1 && direction !== -1) ||
        !finitePositive(entryPrice) || !finitePositive(stopLoss) ||
        !finitePositive(takeProfit) ||
        !Number.isInteger(maxHoldBars) || maxHoldBars < 1 ||
        !Number.isFinite(feeBpsPerSide) || feeBpsPerSide < 0 || feeBpsPerSide > 1000 ||
        !Number.isFinite(slippageBpsPerSide) || slippageBpsPerSide < 0 || slippageBpsPerSide > 1000) {
      return null;
    }

    if ((direction === 1 && !(stopLoss < entryPrice && takeProfit > entryPrice)) ||
        (direction === -1 && !(stopLoss > entryPrice && takeProfit < entryPrice))) {
      return null;
    }

    // entryIndex identifies the candle whose OPEN is the paper/backtest entry.
    // The entry candle itself is included in the holding period and exit checks.
    const exitLimit = entryIndex + maxHoldBars - 1;
    if (exitLimit >= candles.length) return null;

    let exitIndex = -1;
    let exitPrice = NaN;
    let exitReason = '';

    for (let index = entryIndex; index <= exitLimit; index += 1) {
      const candle = candles[index];
      if (!candle || !finitePositive(candle.open) || !finitePositive(candle.high) ||
          !finitePositive(candle.low) || !finitePositive(candle.close) ||
          candle.high < candle.low || candle.high < candle.open ||
          candle.high < candle.close || candle.low > candle.open ||
          candle.low > candle.close) {
        return null;
      }

      // Conservative OHLC rule: when stop and target are both touched in one
      // candle, assume the stop was filled first. Gap-through stops use the
      // worse candle open; favorable target gaps use the candle open.
      const stopHit = direction === 1
        ? candle.low <= stopLoss
        : candle.high >= stopLoss;
      const targetHit = direction === 1
        ? candle.high >= takeProfit
        : candle.low <= takeProfit;

      if (stopHit) {
        const gapThroughStop = direction === 1
          ? candle.open < stopLoss
          : candle.open > stopLoss;
        exitIndex = index;
        exitPrice = gapThroughStop ? candle.open : stopLoss;
        exitReason = 'stop';
        break;
      }
      if (targetHit) {
        const favorableTargetGap = direction === 1
          ? candle.open > takeProfit
          : candle.open < takeProfit;
        exitIndex = index;
        exitPrice = favorableTargetGap ? candle.open : takeProfit;
        exitReason = 'target';
        break;
      }

      if (index === exitLimit) {
        exitIndex = index;
        exitPrice = candle.close;
        exitReason = 'time';
      }
    }

    if (exitIndex < 0 || !finitePositive(exitPrice)) return null;

    const feeRate = feeBpsPerSide / 10000;
    const slippageRate = slippageBpsPerSide / 10000;
    const entryExecution = entryPrice * (1 + direction * slippageRate);
    const exitExecution = exitPrice * (1 - direction * slippageRate);
    const riskPerUnit = Math.abs(entryPrice - stopLoss);
    const grossPnlPerUnit = direction * (exitPrice - entryPrice);
    const slippageCostPerUnit =
      Math.abs(entryExecution - entryPrice) + Math.abs(exitExecution - exitPrice);
    const feeCostPerUnit = (entryExecution + exitExecution) * feeRate;
    const netPnlPerUnit =
      direction * (exitExecution - entryExecution) - feeCostPerUnit;
    const grossR = grossPnlPerUnit / riskPerUnit;
    const slippageCostR = slippageCostPerUnit / riskPerUnit;
    const feeCostR = feeCostPerUnit / riskPerUnit;
    const netR = netPnlPerUnit / riskPerUnit;
    const outcome = netR > 1e-9 ? 'win' : netR < -1e-9 ? 'loss' : 'breakeven';

    return {
      entryIndex,
      exitIndex,
      direction,
      entryPrice,
      exitPrice,
      stopLoss,
      takeProfit,
      exitReason,
      outcome,
      grossR,
      feeCostR,
      slippageCostR,
      netR
    };
  }

  function summarizeTrades(input) {
    const trades = Array.isArray(input)
      ? input.filter(trade => trade && Number.isFinite(trade.netR))
      : [];
    const wins = trades.filter(trade => trade.outcome === 'win').length;
    const losses = trades.filter(trade => trade.outcome === 'loss').length;
    const breakeven = trades.filter(trade => trade.outcome === 'breakeven').length;
    const grossProfitR = trades.reduce((sum, trade) => sum + Math.max(0, trade.netR), 0);
    const grossLossR = trades.reduce((sum, trade) => sum + Math.min(0, trade.netR), 0);
    const totalNetR = trades.reduce((sum, trade) => sum + trade.netR, 0);
    const totalGrossR = trades.reduce((sum, trade) => sum + trade.grossR, 0);
    const feeCostR = trades.reduce((sum, trade) => sum + trade.feeCostR, 0);
    const slippageCostR = trades.reduce((sum, trade) => sum + trade.slippageCostR, 0);

    let equityR = 0;
    let peakR = 0;
    let maxDrawdownR = 0;
    trades.forEach(trade => {
      equityR += trade.netR;
      peakR = Math.max(peakR, equityR);
      maxDrawdownR = Math.max(maxDrawdownR, peakR - equityR);
    });

    const totalTrades = trades.length;
    const profitFactor = grossLossR < 0
      ? grossProfitR / Math.abs(grossLossR)
      : grossProfitR > 0 ? Infinity : null;

    return {
      totalTrades,
      wins,
      losses,
      breakeven,
      timeExits: trades.filter(trade => trade.exitReason === 'time').length,
      winRatePct: totalTrades ? wins / totalTrades * 100 : null,
      profitFactor,
      expectancyR: totalTrades ? totalNetR / totalTrades : null,
      maxDrawdownR,
      totalNetR,
      totalGrossR,
      feeCostR,
      slippageCostR,
      trades
    };
  }

  const api = Object.freeze({ simulateTrade, summarizeTrades });
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.KPrimeBacktest = api;
  }
})();
