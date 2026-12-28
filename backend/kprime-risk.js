/* K-PRIME Risk Management Engine.
 * Deterministic risk calculations for research and paper-trading workflows.
 * This module never submits, routes or manages exchange orders.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.KPrimeRisk = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const DEFAULTS = Object.freeze({
    riskPct: 1,
    feeBpsPerSide: 10,
    slippageBpsPerSide: 5,
    maxExposurePct: 100,
    leverage: 1,
    maxLeverage: 3,
    maintenanceMarginPct: 0.5
  });

  const finite = value => Number.isFinite(Number(value));
  const positive = value => finite(value) && Number(value) > 0;
  const round = value => Number(Number(value).toFixed(10));
  const roundDown = (value, step) => step > 0
    ? round(Math.floor((value + step * 1e-10) / step) * step)
    : round(value);

  function normalizeDirection(value) {
    const side = String(value == null ? '' : value).trim().toUpperCase();
    if (side === 'BUY' || side === 'LONG' || side === '1') return 1;
    if (side === 'SELL' || side === 'SHORT' || side === '-1') return -1;
    return 0;
  }

  function blockedPlan(errors, warnings) {
    return {
      ready: false, status: 'BLOCKED', errors: errors || [], warnings: warnings || [],
      quantity: 0, notional: 0, riskBudget: null, estimatedRiskAmount: null,
      netRewardRiskRatio: null, liquidation: null
    };
  }

  function calculatePosition(input = {}) {
    const direction = normalizeDirection(input.direction ?? input.side);
    const entry = Number(input.entry);
    const stopLoss = Number(input.stopLoss);
    const target1 = Number(input.target1);
    const equity = Number(input.equity);
    const riskPct = input.riskPct == null ? DEFAULTS.riskPct : Number(input.riskPct);
    const feeBpsPerSide = input.feeBpsPerSide == null ? DEFAULTS.feeBpsPerSide : Number(input.feeBpsPerSide);
    const slippageBpsPerSide = input.slippageBpsPerSide == null ? DEFAULTS.slippageBpsPerSide : Number(input.slippageBpsPerSide);
    const maxExposurePct = input.maxExposurePct == null ? DEFAULTS.maxExposurePct : Number(input.maxExposurePct);
    const leverage = input.leverage == null ? DEFAULTS.leverage : Number(input.leverage);
    const maxLeverage = input.maxLeverage == null ? DEFAULTS.maxLeverage : Number(input.maxLeverage);
    const maintenanceMarginPct = input.maintenanceMarginPct == null
      ? DEFAULTS.maintenanceMarginPct : Number(input.maintenanceMarginPct);
    const quantityStep = input.quantityStep == null ? 0 : Number(input.quantityStep);
    const minQuantity = input.minQuantity == null ? 0 : Number(input.minQuantity);
    const errors = [];
    const warnings = [];

    if (!direction) errors.push('Choose BUY/LONG or SELL/SHORT direction.');
    if (!positive(entry)) errors.push('Entry price must be a positive number.');
    if (!positive(stopLoss)) errors.push('Stop-loss price must be a positive number.');
    if (!positive(target1)) errors.push('Target price must be a positive number.');
    if (!positive(equity)) errors.push('Account equity must be a positive number.');
    if (!finite(riskPct) || riskPct <= 0 || riskPct > 10) errors.push('Risk per trade must be greater than 0% and no more than 10%.');
    if (!finite(feeBpsPerSide) || feeBpsPerSide < 0 || feeBpsPerSide > 1000) errors.push('Fee must be between 0 and 1,000 basis points per side.');
    if (!finite(slippageBpsPerSide) || slippageBpsPerSide < 0 || slippageBpsPerSide > 1000) errors.push('Slippage must be between 0 and 1,000 basis points per side.');
    if (!finite(maxExposurePct) || maxExposurePct <= 0 || maxExposurePct > 1000) errors.push('Maximum gross exposure must be between 0% and 1,000% of equity.');
    if (!finite(leverage) || leverage < 1 || leverage > 100) errors.push('Leverage must be between 1x and 100x.');
    if (!finite(maxLeverage) || maxLeverage < 1 || maxLeverage > 100) errors.push('Maximum leverage cap must be between 1x and 100x.');
    if (finite(leverage) && finite(maxLeverage) && leverage > maxLeverage) errors.push('Selected leverage exceeds the configured leverage cap.');
    if (!finite(maintenanceMarginPct) || maintenanceMarginPct < 0 || maintenanceMarginPct >= 50) errors.push('Maintenance margin must be at least 0% and below 50%.');
    if (!finite(quantityStep) || quantityStep < 0) errors.push('Quantity step must be zero or a positive number.');
    if (!finite(minQuantity) || minQuantity < 0) errors.push('Minimum quantity must be zero or a positive number.');

    if (direction === 1 && positive(entry) && positive(stopLoss) && positive(target1)) {
      if (!(stopLoss < entry && target1 > entry)) errors.push('For a BUY plan, the stop must be below entry and target must be above entry.');
    }
    if (direction === -1 && positive(entry) && positive(stopLoss) && positive(target1)) {
      if (!(stopLoss > entry && target1 < entry)) errors.push('For a SELL plan, the stop must be above entry and target must be below entry.');
    }
    if (errors.length) return blockedPlan(errors, warnings);

    const stopDistance = Math.abs(entry - stopLoss);
    const grossRiskPerUnit = stopDistance;
    const feeRate = feeBpsPerSide / 10000;
    const slippageRate = slippageBpsPerSide / 10000;
    const feePerUnitAtStop = (entry + stopLoss) * feeRate;
    const slippagePerUnitAtStop = (entry + stopLoss) * slippageRate;
    const totalRiskPerUnit = grossRiskPerUnit + feePerUnitAtStop + slippagePerUnitAtStop;
    const riskBudget = equity * riskPct / 100;
    const idealQuantity = riskBudget / totalRiskPerUnit;
    const exposureLimit = equity * maxExposurePct / 100;
    const leverageLimit = equity * maxLeverage;
    const notionalLimit = Math.min(exposureLimit, leverageLimit);
    const quantityLimit = notionalLimit / entry;
    const quantity = roundDown(Math.min(idealQuantity, quantityLimit), quantityStep);

    if (!(quantity > 0)) errors.push('Calculated position size is zero after exposure and quantity-step limits.');
    if (quantity > 0 && quantity < minQuantity) errors.push('Calculated position is below the market minimum quantity.');
    if (errors.length) return blockedPlan(errors, warnings);

    const notional = quantity * entry;
    const grossRiskAmount = quantity * grossRiskPerUnit;
    const feeCostAtStop = quantity * feePerUnitAtStop;
    const slippageCostAtStop = quantity * slippagePerUnitAtStop;
    const estimatedRiskAmount = grossRiskAmount + feeCostAtStop + slippageCostAtStop;
    const targetCostPerUnit = (entry + target1) * (feeRate + slippageRate);
    const grossRewardPerUnit = direction * (target1 - entry);
    const netRewardAmount = quantity * (grossRewardPerUnit - targetCostPerUnit);
    const netRewardRiskRatio = estimatedRiskAmount > 0 ? netRewardAmount / estimatedRiskAmount : null;
    const marginRequired = notional / leverage;
    const actualLeverage = notional / equity;
    const limitedByExposure = idealQuantity > quantityLimit + 1e-10;
    const liquidationDistancePct = 100 / leverage - maintenanceMarginPct;
    let liquidation = null;

    if (leverage > 1) {
      if (liquidationDistancePct <= 0) {
        warnings.push('No positive liquidation buffer remains at this leverage and maintenance-margin assumption.');
      } else {
        const price = direction === 1
          ? entry * (1 - liquidationDistancePct / 100)
          : entry * (1 + liquidationDistancePct / 100);
        const stopBufferPct = direction === 1
          ? (stopLoss - price) / entry * 100
          : (price - stopLoss) / entry * 100;
        const beforeStop = stopBufferPct < 0;
        liquidation = {
          estimatedPrice: round(price),
          distanceFromEntryPct: round(liquidationDistancePct),
          stopBufferPct: round(stopBufferPct),
          mayLiquidateBeforeStop: beforeStop,
          methodology: 'Simplified isolated-margin estimate; exchange maintenance tiers, fees, funding and cross-margin are not modeled.'
        };
        if (beforeStop) warnings.push('Estimated liquidation may occur before the planned stop. Reduce leverage or revise the plan.');
        else if (stopBufferPct < 1) warnings.push('Liquidation buffer beyond the stop is very small under this simplified estimate.');
        warnings.push('Liquidation estimate is indicative only; the exchange calculation may differ materially.');
      }
    }

    if (limitedByExposure) warnings.push('Position size was capped by the gross-exposure or leverage limit, below the full risk-budget size.');
    if (feeCostAtStop + slippageCostAtStop >= grossRiskAmount * 0.25) {
      warnings.push('Estimated fees and slippage are a material share of the gross stop risk.');
    }

    return {
      ready: true,
      status: warnings.length ? 'READY WITH WARNINGS' : 'READY',
      direction: direction === 1 ? 'BUY' : 'SELL',
      entry: round(entry), stopLoss: round(stopLoss), target1: round(target1),
      equity: round(equity), riskPct: round(riskPct), riskBudget: round(riskBudget),
      quantity: round(quantity), quantityStep: round(quantityStep),
      notional: round(notional), notionalLimit: round(notionalLimit),
      grossRiskAmount: round(grossRiskAmount),
      feeCostAtStop: round(feeCostAtStop),
      slippageCostAtStop: round(slippageCostAtStop),
      estimatedRiskAmount: round(estimatedRiskAmount),
      riskBudgetUtilizationPct: round(estimatedRiskAmount / riskBudget * 100),
      netRewardAmount: round(netRewardAmount),
      netRewardRiskRatio: Number.isFinite(netRewardRiskRatio) ? round(netRewardRiskRatio) : null,
      leverage: round(leverage), actualLeverage: round(actualLeverage),
      marginRequired: round(marginRequired),
      limitedByExposure, liquidation, errors, warnings,
      assumptions: [
        'Risk estimate includes the planned entry-to-stop move, estimated two-sided fees and two-sided slippage.',
        'Quantity is rounded down to the configured lot step; actual fills, gaps and funding can change realized loss.',
        'This is a research/planning calculation only and does not submit or manage orders.'
      ]
    };
  }

  function evaluatePortfolio(input = {}) {
    const equity = Number(input.equity);
    const positions = Array.isArray(input.positions) ? input.positions : [];
    const feeBpsPerSide = input.feeBpsPerSide == null ? DEFAULTS.feeBpsPerSide : Number(input.feeBpsPerSide);
    const slippageBpsPerSide = input.slippageBpsPerSide == null ? DEFAULTS.slippageBpsPerSide : Number(input.slippageBpsPerSide);
    const maxPortfolioRiskPct = input.maxPortfolioRiskPct == null ? 3 : Number(input.maxPortfolioRiskPct);
    const maxTotalExposurePct = input.maxTotalExposurePct == null ? 200 : Number(input.maxTotalExposurePct);
    const maxSingleAssetExposurePct = input.maxSingleAssetExposurePct == null ? 50 : Number(input.maxSingleAssetExposurePct);
    const correlationThreshold = input.correlationThreshold == null ? 0.7 : Number(input.correlationThreshold);
    const errors = [];
    const warnings = [];
    if (!positive(equity)) errors.push('Portfolio equity is unavailable or invalid.');
    if (!finite(feeBpsPerSide) || feeBpsPerSide < 0 || feeBpsPerSide > 1000) errors.push('Portfolio fee assumption is invalid.');
    if (!finite(slippageBpsPerSide) || slippageBpsPerSide < 0 || slippageBpsPerSide > 1000) errors.push('Portfolio slippage assumption is invalid.');
    if (!finite(maxPortfolioRiskPct) || maxPortfolioRiskPct <= 0 || maxPortfolioRiskPct > 100) errors.push('Portfolio risk limit is invalid.');
    if (!finite(maxTotalExposurePct) || maxTotalExposurePct <= 0 || maxTotalExposurePct > 2000) errors.push('Total exposure limit is invalid.');
    if (!finite(maxSingleAssetExposurePct) || maxSingleAssetExposurePct <= 0 || maxSingleAssetExposurePct > 1000) errors.push('Single-asset exposure limit is invalid.');
    if (!finite(correlationThreshold) || correlationThreshold < 0 || correlationThreshold > 1) errors.push('Correlation threshold must be between 0 and 1.');
    if (errors.length) return { ready:false, blocked:true, status:'BLOCKED', errors, warnings, positions:[] };

    let totalExposure = 0, totalOpenRisk = 0, longExposure = 0, shortExposure = 0;
    let riskKnown = true;
    const byAsset = Object.create(null);
    const normalized = [];
    positions.forEach((position, index) => {
      const direction = normalizeDirection(position && (position.direction ?? position.side));
      const quantity = Number(position && (position.quantity ?? position.qty));
      const entry = Number(position && (position.entry ?? position.averageEntry));
      const currentPrice = positive(position && position.currentPrice) ? Number(position.currentPrice) : entry;
      const stopLoss = Number(position && position.stopLoss);
      const symbol = String(position && position.symbol || ('POSITION_' + (index + 1))).toUpperCase();
      if (!direction || !positive(quantity) || !positive(entry) || !positive(currentPrice)) {
        errors.push(symbol + ': direction, quantity, entry and current price are required.');
        return;
      }
      const exposure = quantity * currentPrice;
      totalExposure += exposure;
      if (direction === 1) longExposure += exposure;
      else shortExposure += exposure;
      byAsset[symbol] = (byAsset[symbol] || 0) + exposure;
      let riskAmount = null;
      if (!positive(stopLoss) || (direction === 1 ? stopLoss >= entry : stopLoss <= entry)) {
        riskKnown = false;
        errors.push(symbol + ': a valid stop-loss is missing; open risk cannot be bounded.');
      } else {
        const stopCostRate = (feeBpsPerSide + slippageBpsPerSide) / 10000;
        riskAmount = quantity * (Math.abs(entry - stopLoss) + (entry + stopLoss) * stopCostRate);
        totalOpenRisk += riskAmount;
      }
      normalized.push({
        symbol, direction: direction === 1 ? 'LONG' : 'SHORT',
        quantity: round(quantity), entry: round(entry), currentPrice: round(currentPrice),
        stopLoss: positive(stopLoss) ? round(stopLoss) : null,
        exposure: round(exposure), riskAmount: riskAmount == null ? null : round(riskAmount)
      });
    });

    const totalExposurePct = totalExposure / equity * 100;
    const totalOpenRiskPct = totalOpenRisk / equity * 100;
    if (totalExposurePct > maxTotalExposurePct) errors.push('Gross portfolio exposure exceeds the configured total exposure limit.');
    if (riskKnown && totalOpenRiskPct > maxPortfolioRiskPct) errors.push('Aggregate open-position risk exceeds the configured portfolio risk limit.');
    Object.entries(byAsset).forEach(([symbol, exposure]) => {
      if (exposure / equity * 100 > maxSingleAssetExposurePct) errors.push(symbol + ' exposure exceeds the configured single-asset limit.');
    });

    const correlationPairs = Array.isArray(input.correlations) ? input.correlations : [];
    correlationPairs.forEach(pair => {
      const a = String(pair && (pair.symbolA ?? pair.a) || '').toUpperCase();
      const b = String(pair && (pair.symbolB ?? pair.b) || '').toUpperCase();
      const correlation = Number(pair && pair.correlation);
      const left = normalized.filter(position => position.symbol === a);
      const right = normalized.filter(position => position.symbol === b);
      if (!a || !b || !finite(correlation) || Math.abs(correlation) < correlationThreshold || !left.length || !right.length) return;
      if (left.some(x => right.some(y => x.direction === y.direction))) {
        warnings.push(a + ' and ' + b + ' have highly correlated same-direction exposure; combined risk may be concentrated.');
      }
    });

    const blocked = errors.length > 0;
    return {
      ready: true, blocked,
      status: blocked ? 'BLOCKED' : warnings.length ? 'WITH WARNINGS' : 'WITHIN LIMITS',
      allowNewRisk: !blocked,
      equity: round(equity), positionCount: normalized.length,
      totalExposure: round(totalExposure), totalExposurePct: round(totalExposurePct),
      longExposure: round(longExposure), shortExposure: round(shortExposure),
      totalOpenRisk: round(totalOpenRisk), totalOpenRiskPct: round(totalOpenRiskPct),
      riskKnown, byAsset: Object.fromEntries(Object.entries(byAsset).map(([key,value])=>[key,round(value)])),
      positions: normalized, errors, warnings
    };
  }

  function evaluateGuards(input = {}) {
    const currentEquity = Number(input.currentEquity);
    const dayStartEquity = Number(input.dayStartEquity);
    const peakEquity = Number(input.peakEquity);
    const maxDailyLossPct = input.maxDailyLossPct == null ? 3 : Number(input.maxDailyLossPct);
    const maxDrawdownPct = input.maxDrawdownPct == null ? 10 : Number(input.maxDrawdownPct);
    const consecutiveLosses = input.consecutiveLosses == null ? 0 : Number(input.consecutiveLosses);
    const maxConsecutiveLosses = input.maxConsecutiveLosses == null ? 3 : Number(input.maxConsecutiveLosses);
    const reasons = [];
    const warnings = [];

    if (!positive(currentEquity) || !positive(dayStartEquity) || !positive(peakEquity)) {
      return {
        ready:false, blocked:true, status:'BLOCKED',
        reasons:['Current, day-start and peak equity are required to evaluate account guards.'],
        warnings, dailyLossPct:null, drawdownPct:null, remainingDailyLossAmount:null
      };
    }
    if (!finite(maxDailyLossPct) || maxDailyLossPct <= 0 || maxDailyLossPct > 100) reasons.push('Daily loss limit is invalid.');
    if (!finite(maxDrawdownPct) || maxDrawdownPct <= 0 || maxDrawdownPct > 100) reasons.push('Maximum drawdown limit is invalid.');
    if (!Number.isInteger(consecutiveLosses) || consecutiveLosses < 0) reasons.push('Consecutive-loss count is invalid.');
    if (!Number.isInteger(maxConsecutiveLosses) || maxConsecutiveLosses < 1 || maxConsecutiveLosses > 100) reasons.push('Maximum consecutive-loss limit is invalid.');
    if (input.emergencyLock === true) reasons.push('Emergency risk lock is active.');
    if (input.cooldownActive === true) reasons.push('Risk cooldown is active.');

    const dailyLossAmount = Math.max(0, dayStartEquity - currentEquity);
    const dailyLossPct = dailyLossAmount / dayStartEquity * 100;
    const drawdownAmount = Math.max(0, peakEquity - currentEquity);
    const drawdownPct = drawdownAmount / peakEquity * 100;
    if (finite(maxDailyLossPct) && maxDailyLossPct > 0 && dailyLossPct >= maxDailyLossPct) {
      reasons.push('Maximum daily loss limit has been reached.');
    }
    if (finite(maxDrawdownPct) && maxDrawdownPct > 0 && drawdownPct >= maxDrawdownPct) {
      reasons.push('Maximum account drawdown limit has been reached.');
    }
    if (Number.isInteger(maxConsecutiveLosses) && maxConsecutiveLosses > 0 && consecutiveLosses >= maxConsecutiveLosses) {
      reasons.push('Consecutive-loss protection has been triggered.');
    }
    if (dailyLossPct >= maxDailyLossPct * 0.8 && dailyLossPct < maxDailyLossPct) {
      warnings.push('Daily loss is within 20% of the configured hard limit.');
    }

    const blocked = reasons.length > 0;
    return {
      ready:true, blocked, allowNewRisk:!blocked,
      status:blocked ? 'BLOCKED' : warnings.length ? 'CAUTION' : 'WITHIN LIMITS',
      currentEquity:round(currentEquity), dailyLossAmount:round(dailyLossAmount),
      dailyLossPct:round(dailyLossPct), drawdownAmount:round(drawdownAmount),
      drawdownPct:round(drawdownPct), consecutiveLosses,
      remainingDailyLossAmount:round(Math.max(0, dayStartEquity * maxDailyLossPct / 100 - dailyLossAmount)),
      reasons, warnings
    };
  }

  return Object.freeze({
    DEFAULTS, normalizeDirection, calculatePosition, evaluatePortfolio, evaluateGuards
  });
});
