(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { candles: [], symbol: 'BTC', interval: '15m', riskContext: null };
  const fmt = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : '—';
  const set = (id, value) => { $(id).textContent = String(value); };
  const setStatus = (value, isError = false) => {
    $('status').textContent = value;
    $('status').style.color = isError ? '#ef7777' : '#e8c875';
  };
  const intervalLabel = value => ({'15m':'15m','1h':'1h','4h':'4h','1d':'1d'})[value] || value;

  function renderStrategies(result) {
    const host = $('strategies');
    host.replaceChildren();
    result.strategies.forEach(item => {
      const card = document.createElement('article');
      card.className = 'item';
      const heading = document.createElement('strong');
      heading.textContent = item.name + ' · ' + item.status;
      const detail = document.createElement('p');
      detail.textContent = item.reason + ' · Alignment ' + item.alignmentScore + '/100';
      card.append(heading, detail);
      host.append(card);
    });
    if (!result.strategies.length) host.textContent = result.reason || 'No strategy data.';
  }

  function runBacktest(candles, holdBars) {
    const trades = [];
    const start = Math.max(KPrimeEngine.MIN_CANDLES - 1, 34);
    const stride = Math.max(1, Math.ceil(candles.length / 1800));
    for (let index = start; index < candles.length - holdBars;) {
      const analysis = KPrimeEngine.analyze(candles.slice(0, index + 1));
      if (!analysis.ready || analysis.signal === 'HOLD' || !analysis.risk) {
        index += stride;
        continue;
      }
      const direction = analysis.signal === 'BUY' ? 1 : -1;
      const entryIndex = index + 1;
      const entryPrice = candles[entryIndex].open;
      const stopDistance = Math.abs(analysis.risk.entry - analysis.risk.stopLoss);
      const targetDistance = Math.abs(analysis.risk.target1 - analysis.risk.entry);
      if (!(entryPrice > 0 && stopDistance > 0 && targetDistance > 0)) {
        index += stride;
        continue;
      }
      const stopLoss = entryPrice - direction * stopDistance;
      const takeProfit = entryPrice + direction * targetDistance;
      const trade = KPrimeBacktest.simulateTrade({
        candles, entryIndex, direction, entryPrice, stopLoss, takeProfit,
        maxHoldBars: holdBars, feeBpsPerSide: 10, slippageBpsPerSide: 5
      });
      if (trade) {
        trades.push(trade);
        index = trade.exitIndex + 1;
      } else {
        index += stride;
      }
    }
    return { summary: KPrimeBacktest.summarizeTrades(trades), stride };
  }

  function renderBacktest(summary) {
    set('trades', summary.totalTrades);
    set('winrate', summary.winRatePct == null ? '—' : fmt(summary.winRatePct, 1) + '%');
    set('pf', summary.profitFactor === Infinity ? '∞' : fmt(summary.profitFactor, 2));
    set('netr', fmt(summary.totalNetR, 2) + ' R');
    set('dd', fmt(summary.maxDrawdownR, 2) + ' R');
    set('expectancy', summary.expectancyR == null ? '—' : fmt(summary.expectancyR, 3) + ' R');
    $('sample-note').textContent = summary.totalTrades < 30
      ? 'Provisional sample: fewer than 30 closed trades. Do not treat this as validated performance.'
      : 'Research sample only. Larger independent forward samples are still required.';
  }


  function renderRiskPlan(context) {
    if (context) state.riskContext = context;
    const current = state.riskContext;
    const host = $('risk-plan');
    const note = $('risk-guard-note');
    host.replaceChildren();
    if (!current || !current.trustReady) {
      host.textContent = 'Risk planning is withheld because market-data trust is blocked or no trusted analysis is available.';
      note.textContent = 'Daily-loss, drawdown and open-position guards require a connected account-state snapshot; none is assumed here.';
      return;
    }
    if (!['BUY', 'SELL'].includes(current.signal) || !current.risk) {
      host.textContent = 'No qualified BUY/SELL plan is available. The current signal is HOLD or a valid stop/target is unavailable.';
      note.textContent = 'No position size is suggested for HOLD. This planner never places orders.';
      return;
    }

    const plan = KPrimeRisk.calculatePosition({
      direction: current.signal,
      entry: current.risk.entry,
      stopLoss: current.risk.stopLoss,
      target1: current.risk.target1,
      equity: Number($('risk-equity').value),
      riskPct: Number($('risk-pct').value),
      leverage: Number($('risk-leverage').value),
      maxLeverage: 3,
      maxExposurePct: Number($('risk-exposure').value),
      feeBpsPerSide: Number($('risk-fees').value),
      slippageBpsPerSide: Number($('risk-slippage').value),
      maintenanceMarginPct: 0.5
    });

    function metric(label, value, detail) {
      const card = document.createElement('div');
      card.className = 'metric';
      const small = document.createElement('small');
      small.textContent = label;
      const strong = document.createElement('strong');
      strong.textContent = value;
      const caption = document.createElement('small');
      caption.textContent = detail || '';
      card.append(small, strong, caption);
      host.append(card);
    }

    if (!plan.ready) {
      const message = document.createElement('p');
      message.className = 'negative';
      message.textContent = plan.errors.join(' ');
      host.append(message);
      note.textContent = 'Correct the planner inputs before reviewing a position estimate. No order is placed.';
      return;
    }

    metric('Estimated maximum loss', fmt(plan.estimatedRiskAmount, 2) + ' USDT',
      'Risk budget ' + fmt(plan.riskBudget, 2) + ' USDT · ' + fmt(plan.riskBudgetUtilizationPct, 1) + '% used');
    metric('Position quantity', fmt(plan.quantity, 6) + ' ' + state.symbol,
      'Rounded down to the configured quantity step');
    metric('Gross position value', fmt(plan.notional, 2) + ' USDT',
      fmt(plan.actualLeverage, 2) + 'x effective gross exposure');
    metric('Estimated margin', fmt(plan.marginRequired, 2) + ' USDT',
      'At selected leverage ' + fmt(plan.leverage, 2) + 'x');
    metric('Net reward / risk', plan.netRewardRiskRatio == null ? '—' : fmt(plan.netRewardRiskRatio, 2) + ' R',
      'Target 1 after estimated two-sided fees and slippage');
    metric('Liquidation estimate', plan.liquidation ? fmt(plan.liquidation.estimatedPrice, 4) + ' USDT' : 'Not estimated at 1×',
      plan.liquidation ? 'Stop buffer ' + fmt(plan.liquidation.stopBufferPct, 2) + '% · simplified isolated-margin model' : 'No leverage-based estimate for 1× planning');

    const notices = [...plan.errors, ...plan.warnings];
    if (notices.length) {
      const list = document.createElement('div');
      list.className = 'item';
      const heading = document.createElement('strong');
      heading.textContent = plan.errors.length ? 'Plan requires attention' : 'Risk warnings';
      list.append(heading);
      notices.forEach(value => {
        const row = document.createElement('p');
        row.textContent = value;
        list.append(row);
      });
      host.append(list);
    } else {
      const ready = document.createElement('p');
      ready.className = 'positive';
      ready.textContent = 'Position estimate is within the configured planning caps.';
      host.append(ready);
    }
    note.textContent = 'Gross stop risk, estimated fees and slippage are included. Daily loss, drawdown and portfolio exposure are not verified because live account and open-position state is not connected. This is paper/research planning only; actual fills and gaps can increase losses.';
  }

  function refreshRiskPlan() {
    if (state.riskContext) renderRiskPlan();
  }

  function renderIndicatorMatrix(result) {
    const host = $('indicator-matrix');
    host.replaceChildren();
    const rows = [
      ['EMA 9', result.latest.ema9, 4], ['EMA 21', result.latest.ema21, 4],
      ['EMA 50', result.latest.ema50, 4], ['EMA 200', result.latest.ema200, 4],
      ['SMA 20', result.latest.sma20, 4], ['RSI 14', result.latest.rsi, 2],
      ['MACD Histogram', result.latest.macdHistogram, 5], ['ATR 14', result.latest.atr, 4],
      ['ADX 14', result.latest.adx, 2], ['+DI / -DI', null, 2],
      ['Stoch RSI K / D', null, 2], ['VWAP (window)', result.latest.vwap, 4],
      ['Bollinger Upper', result.latest.bollingerUpper, 4], ['Bollinger Lower', result.latest.bollingerLower, 4],
      ['Supertrend', result.latest.supertrend, 4], ['CCI 20', result.latest.cci, 2],
      ['MFI 14', result.latest.mfi, 2], ['OBV', result.latest.obv, 0],
      ['ROC 12 %', result.latest.roc, 2], ['Williams %R', result.latest.williamsR, 2],
      ['Parabolic SAR', result.latest.parabolicSar, 4], ['Ichimoku Span A', result.latest.ichimokuSpanA, 4],
      ['Ichimoku Span B', result.latest.ichimokuSpanB, 4], ['Keltner Upper', result.latest.keltnerUpper, 4],
      ['Donchian Upper', result.latest.donchianUpper, 4], ['Aroon Up / Down', null, 2],
      ['CMF 20', result.latest.cmf, 3]
    ];
    for (const row of rows) {
      let value = row[1];
      if (row[0] === '+DI / -DI') {
        value = Number.isFinite(result.latest.plusDi) && Number.isFinite(result.latest.minusDi)
          ? fmt(result.latest.plusDi, 1) + ' / ' + fmt(result.latest.minusDi, 1) : null;
      } else if (row[0] === 'Stoch RSI K / D') {
        value = Number.isFinite(result.latest.stochRsiK) && Number.isFinite(result.latest.stochRsiD)
          ? fmt(result.latest.stochRsiK, 1) + ' / ' + fmt(result.latest.stochRsiD, 1) : null;
      } else if (row[0] === 'Aroon Up / Down') {
        value = Number.isFinite(result.latest.aroonUp) && Number.isFinite(result.latest.aroonDown)
          ? fmt(result.latest.aroonUp, 1) + ' / ' + fmt(result.latest.aroonDown, 1) : null;
      }
      const card = document.createElement('div');
      card.className = 'metric';
      const label = document.createElement('small');
      label.textContent = row[0];
      const strong = document.createElement('strong');
      strong.textContent = typeof value === 'string' ? value : fmt(value, row[2]);
      card.append(label, strong);
      host.append(card);
    }
  }


  function renderDataTrust(result) {
    const host = $('data-trust');
    host.replaceChildren();
    const summary = document.createElement('div');
    summary.className = 'metric';
    const status = document.createElement('small');
    status.textContent = result.status;
    const score = document.createElement('strong');
    score.textContent = result.score + ' / 100';
    const details = document.createElement('small');
    details.textContent = result.candleCount + ' candles · ' + (result.provider || 'provider unknown');
    summary.append(status, score, details);
    host.append(summary);
    const list = document.createElement('div');
    list.className = 'list';
    result.checks.filter(check => check.status !== 'PASS').forEach(check => {
      const item = document.createElement('article');
      item.className = 'item';
      const heading = document.createElement('strong');
      heading.textContent = check.status + ' · ' + check.name;
      const detail = document.createElement('p');
      detail.textContent = check.detail;
      item.append(heading, detail);
      list.append(item);
    });
    if (!list.children.length) list.textContent = 'All current data checks passed.';
    host.append(list);
  }

  function renderEvidence(result) {
    const host = $('signal-evidence');
    host.replaceChildren();
    const summary = document.createElement('div');
    summary.className = 'metric';
    const heading = document.createElement('small');
    heading.textContent = result.status;
    const signal = document.createElement('strong');
    signal.textContent = result.effectiveSignal + ' · Raw engine: ' + result.rawSignal;
    const counts = document.createElement('small');
    counts.textContent = 'Support ' + result.supportCount + ' · Conflict ' + result.conflictCount +
      ' · Neutral ' + result.neutralCount + ' · Data trust ' + result.trust.status;
    summary.append(heading, signal, counts);
    host.append(summary);

    const addGroup = (title, rows) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'list';
      const label = document.createElement('strong');
      label.textContent = title;
      wrapper.append(label);
      if (!rows.length) {
        const empty = document.createElement('p');
        empty.className = 'muted';
        empty.textContent = 'None recorded.';
        wrapper.append(empty);
      } else {
        rows.forEach(text => {
          const item = document.createElement('article');
          item.className = 'item';
          const detail = document.createElement('p');
          detail.textContent = text;
          item.append(detail);
          wrapper.append(item);
        });
      }
      host.append(wrapper);
    };
    addGroup('Supporting evidence', result.support);
    addGroup('Conflicting evidence', result.conflict);
    addGroup('Neutral / unavailable', result.neutral);
  }

  function renderLeague(result) {
    const host = $('strategy-league');
    host.replaceChildren();
    const status = document.createElement('p');
    status.className = 'muted';
    status.textContent = result.status + (result.reason ? ' · ' + result.reason : '');
    host.append(status);
    if (!result.ready || !result.rankings.length) return;
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const header = document.createElement('tr');
    ['#','Strategy','Trades','Win rate','Expectancy R','Drawdown R','Sample'].forEach(value => {
      const cell = document.createElement('th');
      cell.textContent = value;
      header.append(cell);
    });
    thead.append(header);
    const tbody = document.createElement('tbody');
    result.rankings.slice(0, 8).forEach(row => {
      const tr = document.createElement('tr');
      const values = [
        row.rank, row.name, row.summary.totalTrades,
        row.summary.winRatePct == null ? '—' : fmt(row.summary.winRatePct, 1) + '%',
        row.summary.expectancyR == null ? '—' : fmt(row.summary.expectancyR, 3),
        fmt(row.summary.maxDrawdownR, 2),
        row.summary.totalTrades < 30 ? 'PROVISIONAL' : 'FORWARD TEST'
      ];
      values.forEach((value, index) => {
        const cell = document.createElement('td');
        cell.textContent = String(value);
        if (index === 4 && Number(value) > 0) cell.className = 'positive';
        if (index === 4 && Number(value) < 0) cell.className = 'negative';
        tr.append(cell);
      });
      tbody.append(tr);
      if (row.byRegime.length) {
        const regime = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 7;
        cell.textContent = row.byRegime.map(item =>
          item.regime + ': ' + item.summary.totalTrades + ' trades, expectancy ' +
          (item.summary.expectancyR == null ? '—' : fmt(item.summary.expectancyR, 3)) + 'R (' + item.sampleStatus + ')'
        ).join(' · ');
        regime.append(cell);
        tbody.append(regime);
      }
    });
    table.append(thead, tbody);
    host.append(table);
    const note = document.createElement('p');
    note.className = 'muted';
    note.textContent = result.evaluations + ' historical evaluation points · every ' +
      result.stride + ' candle(s) · next-candle-open entries · costs included. Ranking is not a win probability.';
    host.append(note);
  }

  function renderShadow(result) {
    const host = $('shadow-mode');
    host.replaceChildren();
    const summary = document.createElement('div');
    summary.className = 'grid';
    [
      ['Pending', result.pendingCount],
      ['Closed', result.closedCount],
      ['Invalid', result.invalidCount],
      ['Storage', result.storage]
    ].forEach(([labelText, value]) => {
      const metric = document.createElement('div');
      metric.className = 'metric';
      const label = document.createElement('small');
      label.textContent = labelText;
      const strong = document.createElement('strong');
      strong.textContent = String(value);
      metric.append(label, strong);
      summary.append(metric);
    });
    host.append(summary);
    if (!result.recent.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'No eligible BUY/SELL or WATCH setup on the latest validated candle.';
      host.append(empty);
      return;
    }
    const list = document.createElement('div');
    list.className = 'list';
    result.recent.forEach(item => {
      const card = document.createElement('article');
      card.className = 'item';
      const heading = document.createElement('strong');
      heading.textContent = item.source + ' · ' + item.name + ' · ' + item.direction + ' · ' + item.status;
      const detail = document.createElement('p');
      detail.textContent = item.status === 'CLOSED'
        ? item.outcome.toUpperCase() + ' · ' + fmt(item.netR, 3) + 'R · ' + item.exitReason + ' exit · ' + item.regime
        : 'Signal candle ' + new Date(Number(item.signalTime)).toISOString() +
          ' · ' + item.regime + ' · Data ' + item.dataTrust;
      card.append(heading, detail);
      list.append(card);
    });
    host.append(list);
    const note = document.createElement('p');
    note.className = 'muted';
    note.textContent = 'Shadow records are stored locally on this device only. Pending observations settle when a later research refresh supplies their full holding window.';
    host.append(note);
  }


  function renderPatterns(result) {
    const host = $('candlestick-patterns');
    host.replaceChildren();
    const summary = document.createElement('p');
    summary.className = 'muted';
    summary.textContent = result.status + ' · ' + result.patterns.length + ' pattern(s) on latest closed candle';
    host.append(summary);
    if (!result.patterns.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = result.reason || 'No named pattern detected on the latest candle.';
      host.append(empty);
      return;
    }
    const list = document.createElement('div');
    list.className = 'list';
    result.patterns.forEach(pattern => {
      const card = document.createElement('article');
      card.className = 'item';
      const heading = document.createElement('strong');
      heading.textContent = pattern.name + ' · ' + pattern.type;
      const detail = document.createElement('p');
      detail.textContent = pattern.description + ' · Context: ' + pattern.context +
        ' · ' + pattern.status;
      const confirmation = document.createElement('p');
      confirmation.textContent = 'Confirmation: ' + pattern.confirmation;
      card.append(heading, detail, confirmation);
      list.append(card);
    });
    host.append(list);
  }

  function renderMarketStructure(result) {
    const host = $('market-structure');
    host.replaceChildren();
    const summary = document.createElement('div');
    summary.className = 'grid';
    [
      ['Trend', result.trend || result.status],
      ['Confirmed highs', result.pivots?.highs?.length || 0],
      ['Confirmed lows', result.pivots?.lows?.length || 0],
      ['Break events', result.breaks?.length || 0],
      ['Liquidity sweeps', result.sweeps?.length || 0],
      ['Equal-high / low pools', (result.equalHighs?.length || 0) + ' / ' + (result.equalLows?.length || 0)]
    ].forEach(([name,value]) => {
      const card = document.createElement('div');
      card.className = 'metric';
      const label = document.createElement('small');
      label.textContent = name;
      const strong = document.createElement('strong');
      strong.textContent = String(value);
      card.append(label,strong);
      summary.append(card);
    });
    host.append(summary);

    const recentLabels = (result.labels || []).slice(-8);
    const labelText = recentLabels.map(item =>
      item.label + ' ' + item.type + ' @ ' + fmt(item.price,4) +
      ' (pivot ' + item.index + ' / confirmed ' + item.confirmIndex + ')'
    );
    const addList = (title, items) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'list';
      const heading = document.createElement('strong');
      heading.textContent = title;
      wrapper.append(heading);
      if (!items.length) {
        const empty = document.createElement('p');
        empty.className = 'muted';
        empty.textContent = 'None detected in this window.';
        wrapper.append(empty);
      } else {
        items.slice(-8).reverse().forEach(value => {
          const item = document.createElement('article');
          item.className = 'item';
          const detail = document.createElement('p');
          detail.textContent = value;
          item.append(detail);
          wrapper.append(item);
        });
      }
      host.append(wrapper);
    };
    addList('Latest confirmed swing labels', labelText);
    addList('Support / Resistance zones', (result.supportResistance || []).map(zone =>
      zone.type + ' · ' + fmt(zone.low,4) + ' – ' + fmt(zone.high,4) +
      ' · ' + zone.label + ' · confirmed ' + zone.confirmedAt
    ));
    const context = document.createElement('p');
    context.className = 'muted';
    const lines = [];
    if (result.trendlines?.resistance) lines.push('Resistance trendline projected ' + fmt(result.trendlines.resistance.projectedPrice,4));
    if (result.trendlines?.support) lines.push('Support trendline projected ' + fmt(result.trendlines.support.projectedPrice,4));
    if (result.channels) lines.push('Channel candidate · ' + (result.channels.parallel ? 'parallel' : 'non-parallel'));
    if (result.priceAction) lines.push(
      (result.priceAction.consolidation ? 'Consolidation candidate' : 'No narrow consolidation') +
      ' · Compression ' + (result.priceAction.compression ? 'yes' : 'no') +
      ' · Range expansion ' + (result.priceAction.rangeExpansion ? 'yes' : 'no')
    );
    context.textContent = lines.join(' · ') || 'Trendline / range context unavailable.';
    host.append(context);
    addList('BOS / CHoCH / MSS', (result.breaks || []).map(event =>
      event.type + ' ' + event.direction + ' · level ' + fmt(event.level,4) +
      ' · closed candle ' + event.index + ' · ' + event.description
    ));
    addList('BSL / SSL sweep events', (result.sweeps || []).map(event =>
      event.type + ' · level ' + fmt(event.level,4) + ' · candle ' + event.index
    ));
    if (result.fibonacci) {
      const fib = document.createElement('p');
      fib.className = 'muted';
      fib.textContent = 'Fibonacci: ' + Object.entries(result.fibonacci.levels)
        .map(([level,value]) => level + ' = ' + fmt(value,4)).join(' · ');
      host.append(fib);
    }
  }

  function renderSmc(result) {
    const host = $('smc-analysis');
    host.replaceChildren();
    const summary = document.createElement('div');
    summary.className = 'grid';
    [
      ['FVG zones', (result.fvg || []).length],
      ['Inverse FVG', (result.inverseFvg || []).length],
      ['Order Blocks', (result.orderBlocks || []).length],
      ['Mitigated Blocks', (result.mitigationBlocks || []).length],
      ['Breaker Blocks', (result.breakerBlocks || []).length],
      ['Inducement candidates', (result.inducements || []).length]
    ].forEach(([name,value]) => {
      const card = document.createElement('div');
      card.className = 'metric';
      const label = document.createElement('small');
      label.textContent = name;
      const strong = document.createElement('strong');
      strong.textContent = String(value);
      card.append(label,strong);
      summary.append(card);
    });
    host.append(summary);
    const scanNote = document.createElement('p');
    scanNote.className = 'muted';
    scanNote.textContent = 'Recent scan window: ' + (result.scanWindow?.fvgCandles ?? result.candleCount) +
      ' candles · ' + (result.scanWindow?.structureBreaks ?? 0) + ' recent structure breaks.';
    host.append(scanNote);

    const groups = [
      ['Fair Value Gaps / IFVG', (result.fvg || []).slice(-8).reverse().map(zone =>
        zone.type + ' · ' + zone.status + ' · ' + fmt(zone.low,4) + ' – ' + fmt(zone.high,4) +
        ' · created at ' + zone.createdAtIndex
      )],
      ['Order / Mitigation / Breaker Blocks', (result.orderBlocks || []).slice(-8).reverse().map(zone =>
        zone.type + ' · ' + zone.status + ' · ' + fmt(zone.low,4) + ' – ' + fmt(zone.high,4) +
        ' · created at ' + zone.createdAtIndex
      )],
      ['Rejection Blocks', (result.rejectionBlocks || []).slice(-6).reverse().map(zone =>
        zone.type + ' · ' + fmt(zone.low,4) + ' – ' + fmt(zone.high,4) +
        ' · pivot ' + zone.pivotIndex
      )],
      ['Liquidity pools', [
        ...(result.liquidity?.bsl || []).slice(-5).map(level => 'BSL · ' + (level.name || level.status) + ' · ' + fmt(level.price,4)),
        ...(result.liquidity?.ssl || []).slice(-5).map(level => 'SSL · ' + (level.name || level.status) + ' · ' + fmt(level.price,4)),
        ...(result.liquidity?.sweeps || []).slice(-5).map(event => event.type + ' · ' + fmt(event.level,4) + ' · candle ' + event.index)
      ]],
      ['Inducement candidates', (result.inducements || []).slice(-6).reverse().map(item =>
        item.type + ' · ' + item.liquidityType + ' at ' + item.sweepIndex +
        ' · structure break ' + item.structureBreakIndex
      )]
    ];
    groups.forEach(([title,rows]) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'list';
      const heading = document.createElement('strong');
      heading.textContent = title;
      wrapper.append(heading);
      if (!rows.length) {
        const empty = document.createElement('p');
        empty.className = 'muted';
        empty.textContent = 'None detected in this history window.';
        wrapper.append(empty);
      } else rows.forEach(value => {
        const item = document.createElement('article');
        item.className = 'item';
        const detail = document.createElement('p');
        detail.textContent = value;
        item.append(detail);
        wrapper.append(item);
      });
      host.append(wrapper);
    });
    if (result.dealingRange) {
      const range = document.createElement('p');
      range.className = 'muted';
      range.textContent = 'Dealing range: ' + result.dealingRange.location +
        ' · Equilibrium ' + fmt(result.dealingRange.equilibrium,4) +
        ' · Range position ' + fmt(result.dealingRange.rangePct,1) + '%';
      host.append(range);
    }
  }


  function appendMetric(host, labelText, valueText, detailText) {
    const card = document.createElement('div');
    card.className = 'metric';
    const label = document.createElement('small');
    label.textContent = labelText;
    const value = document.createElement('strong');
    value.textContent = valueText;
    card.append(label,value);
    if (detailText) {
      const detail = document.createElement('small');
      detail.textContent = detailText;
      card.append(detail);
    }
    host.append(card);
  }

  function renderVolumeProfile(result) {
    const host = $('volume-profile');
    host.replaceChildren();
    if (!result || !result.ready) {
      host.textContent = result && result.reason ? result.reason : 'Estimated profile is unavailable.';
      return;
    }
    const summary = document.createElement('div');
    summary.className = 'grid';
    appendMetric(summary,'Point of Control (POC)',fmt(result.poc.price,4),fmt(result.poc.volume,2)+' base-volume units');
    appendMetric(summary,'Value Area High',fmt(result.valueArea.high,4),fmt(result.valueArea.coveredPercent,1)+'% volume covered');
    appendMetric(summary,'Value Area Low',fmt(result.valueArea.low,4),result.candleCount+' closed candles');
    host.append(summary);
    const note = document.createElement('p');
    note.className = 'muted';
    note.textContent = result.methodLabel+' · '+result.binCount+' bins · '+fmt(result.totalVolume,2)+' total volume.';
    host.append(note);
    const list = document.createElement('div');
    list.className = 'list';
    result.highVolumeNodes.forEach((node,index)=>{
      const item=document.createElement('article');
      item.className='item';
      const heading=document.createElement('strong');
      heading.textContent='High-volume area '+(index+1)+' · '+fmt(node.low,4)+' – '+fmt(node.high,4);
      const detail=document.createElement('p');
      detail.textContent=fmt(node.volume,2)+' volume · '+fmt(node.percent,1)+'% of window';
      item.append(heading,detail);
      list.append(item);
    });
    host.append(list);
  }

  function renderOrderFlow(result) {
    const host=$('order-flow');
    host.replaceChildren();
    if(!result){
      host.textContent='Order-flow data unavailable.';
      return;
    }
    const grid=document.createElement('div');
    grid.className='grid';
    const cvd=result.cvd||{};
    appendMetric(grid,'CVD · loaded window',cvd.ready?fmt(cvd.cumulativeDelta,4)+' base':'Unavailable',
      cvd.ready?'Recent 6-bar delta '+fmt(cvd.windowDelta,4)+' ('+fmt(cvd.windowDeltaPct,2)+'%)':(cvd.reason||'Taker-buy volume is unavailable.'));
    const book=result.orderBook||{};
    appendMetric(grid,'Spot depth imbalance',book.ready?fmt(book.imbalancePct,1)+'% bids':'Unavailable',
      book.ready?'Spread '+fmt(book.spreadBps,2)+' bps · '+book.depthLevels+' levels':(book.reason||'No depth snapshot.'));
    const footprint=result.footprint||{};
    appendMetric(grid,'Recent aggregate trades',footprint.ready?String(footprint.tradeCount):'Unavailable',
      footprint.ready?'Buy delta '+fmt(footprint.delta,4)+' base':(footprint.reason||'No trade sample.'));
    host.append(grid);
    if(cvd.ready){
      const note=document.createElement('p');
      note.className='muted';
      note.textContent='CVD is exchange-provided taker-buy minus taker-sell base volume. '+cvd.disclaimer;
      host.append(note);
    }
    const title=document.createElement('strong');
    title.textContent='Recent spot Footprint · price-level aggressor volume';
    host.append(title);
    if(!footprint.ready || !footprint.levels.length){
      const empty=document.createElement('p');
      empty.className='muted';
      empty.textContent=footprint.reason||'No footprint levels returned.';
      host.append(empty);
      return;
    }
    const list=document.createElement('div');
    list.className='list';
    footprint.levels.slice(0,12).forEach(level=>{
      const item=document.createElement('article');
      item.className='item';
      const heading=document.createElement('strong');
      heading.textContent=fmt(level.price,6)+' · delta '+fmt(level.delta,4);
      const detail=document.createElement('p');
      detail.textContent='Aggressive buys '+fmt(level.buyVolume,4)+' · aggressive sells '+fmt(level.sellVolume,4)+' · '+level.tradeCount+' aggregate prints';
      item.append(heading,detail);
      list.append(item);
    });
    host.append(list);
    const caveat=document.createElement('p');
    caveat.className='muted';
    caveat.textContent=footprint.disclaimer+(book.ready?' '+book.disclaimer:'');
    host.append(caveat);
  }

  function renderDerivatives(result) {
    const host=$('derivatives');
    host.replaceChildren();
    if(!result || !result.ready){
      host.textContent=result && result.reason?result.reason:'Perpetual derivatives context unavailable.';
      return;
    }
    const grid=document.createElement('div');
    grid.className='grid';
    appendMetric(grid,'Funding rate',result.fundingRatePct==null?'Unavailable':fmt(result.fundingRatePct,4)+'%',
      result.fundingBias);
    appendMetric(grid,'Open interest',result.openInterest==null?'Unavailable':fmt(result.openInterest,4)+' base',
      result.openInterestUsd==null?'USD notional unavailable':'Approx. '+fmt(result.openInterestUsd,2)+' USD');
    appendMetric(grid,'OI history change',result.oiChangePct==null?'Unavailable':fmt(result.oiChangePct,2)+'%',
      result.oiHistoryCount+' historical observations');
    host.append(grid);
    const basis=document.createElement('p');
    basis.className='muted';
    basis.textContent='Mark/index basis: '+(result.basisPct==null?'Unavailable':fmt(result.basisPct,4)+'%')+
      ' · Price change: '+(result.priceChangePct==null?'Unavailable':fmt(result.priceChangePct,3)+'%')+
      ' · Context: '+result.positioningContext;
    host.append(basis);
    const note=document.createElement('p');
    note.className='muted';
    note.textContent=result.disclaimer;
    host.append(note);
  }

  async function fetchPublicJson(url, timeoutMs=7000) {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeoutMs);
    try{
      const response=await fetch(url,{signal:controller.signal,cache:'no-store'});
      if(!response.ok) throw new Error('HTTP '+response.status);
      return await response.json();
    }finally{
      clearTimeout(timer);
    }
  }

  async function loadAdvancedMarketData(symbol, interval) {
    const pair=encodeURIComponent(symbol+'USDT');
    const period=({ '15m':'15m','1h':'1h','4h':'4h','1d':'1d' })[interval]||'15m';
    const spot='https://data-api.binance.vision/api/v3/';
    const futures='https://fapi.binance.com/';
    const requests={
      trades:spot+'aggTrades?symbol='+pair+'&limit=1000',
      orderBook:spot+'depth?symbol='+pair+'&limit=100',
      premiumIndex:futures+'fapi/v1/premiumIndex?symbol='+pair,
      openInterest:futures+'fapi/v1/openInterest?symbol='+pair,
      openInterestHistory:futures+'futures/data/openInterestHist?symbol='+pair+'&period='+period+'&limit=24'
    };
    const entries=await Promise.all(Object.entries(requests).map(async([key,url])=>{
      try{return [key,{ok:true,data:await fetchPublicJson(url)}];}
      catch(error){return [key,{ok:false,error:String(error&&error.message||error)}];}
    }));
    const output={};
    entries.forEach(([key,value])=>{output[key]=value.ok?value.data:null;});
    return {
      trades:output.trades,orderBook:output.orderBook,
      premiumIndex:output.premiumIndex,openInterest:output.openInterest,
      openInterestHistory:output.openInterestHistory,
      errors:Object.fromEntries(entries.filter(([,value])=>!value.ok).map(([key,value])=>[key,value.error]))
    };
  }

  async function runResearch() {
    const symbol = $('symbol').value;
    const interval = $('interval').value;
    const days = Number($('days').value);
    const holdBars = Number($('hold').value);
    const button = $('run');
    button.disabled = true;
    setStatus('Fetching fully closed historical candles for ' + symbol + '…');
    try {
      const result = await KPrimeHistory.fetchHistoricalCandles({symbol, interval, days, maxPages:30, pageLimit:1000, pauseMs:120});
      if (!result.ok || result.candles.length < 80) {
        throw new Error(result.error || 'Not enough historical candles for research.');
      }
      state.candles = result.candles;
      state.symbol = symbol;
      state.interval = interval;
      const trust = KPrimeDataTrust.analyze({
        candles: result.candles, timeframe: interval, provider: result.provider,
        asOfMs: Date.now(), truncated: result.truncated
      });
      const regime = KPrimeRegime.analyze({candles:result.candles,timeframe:interval});
      const strategies = trust.ready
        ? KPrimeStrategies.evaluate({candles:result.candles,regime,timeframe:interval})
        : { status: 'BLOCKED BY DATA QUALITY', strategies: [], bestSetup: null,
            reason: 'Strategy evaluation was withheld because the candle trust status is ' + trust.status + '.' };
      const signal = KPrimeEngine.analyze(result.candles);
      const indicators = KPrimeIndicators.calculate(result.candles);
      renderIndicatorMatrix(indicators);
      const patternResults = trust.ready
        ? KPrimePatterns.analyze({candles:result.candles})
        : {ready:false,status:'BLOCKED BY DATA QUALITY',patterns:[],reason:'Pattern checks withheld because data trust is BLOCKED.'};
      const structureResults = trust.ready
        ? KPrimeMarketStructure.analyze({candles:result.candles,timeframe:interval})
        : {ready:false,status:'BLOCKED BY DATA QUALITY',pivots:{highs:[],lows:[]},labels:[],breaks:[],sweeps:[],equalHighs:[],equalLows:[],supportResistance:[],trend:'BLOCKED'};
      const smcResults = trust.ready
        ? KPrimeSMC.analyze({candles:result.candles,structure:structureResults,timeframe:interval,atr:indicators.latest.atr})
        : {ready:false,status:'BLOCKED BY DATA QUALITY',fvg:[],inverseFvg:[],orderBlocks:[],mitigationBlocks:[],breakerBlocks:[],rejectionBlocks:[],liquidity:{bsl:[],ssl:[],sweeps:[]},inducements:[],dealingRange:null};
      renderPatterns(patternResults);
      renderMarketStructure(structureResults);
      renderSmc(smcResults);
      if (trust.ready) {
        const advanced = await loadAdvancedMarketData(symbol, interval);
        const orderFlow = KPrimeVolumeOrderflow.analyze({
          candles: result.candles,
          trades: advanced.trades,
          orderBook: advanced.orderBook,
          premiumIndex: advanced.premiumIndex,
          openInterest: advanced.openInterest,
          openInterestHistory: advanced.openInterestHistory
        });
        renderVolumeProfile(orderFlow.volumeProfile);
        renderOrderFlow(orderFlow);
        renderDerivatives(orderFlow.derivatives);
      } else {
        renderVolumeProfile({ready:false,reason:'Volume profile withheld because Data Trust is BLOCKED.'});
        renderOrderFlow(null);
        renderDerivatives({ready:false,reason:'Derivatives context is withheld while market-data trust is BLOCKED.'});
      }
      const evidence = KPrimeSignalEvidence.build({
        signal, indicators: indicators.latest, price: result.candles[result.candles.length - 1].close,
        regime, strategy: strategies.bestSetup, trust, timeframe: interval,
        timestamp: result.candles[result.candles.length - 1].time
      });
      renderDataTrust(trust);
      renderEvidence(evidence);
      renderRiskPlan({ signal: evidence.effectiveSignal, risk: signal.risk, trustReady: trust.ready });
      const league = trust.ready ? KPrimeStrategyLeague.run({
        candles: result.candles, timeframe: interval,
        strategyEngine: KPrimeStrategies, regimeEngine: KPrimeRegime,
        backtestEngine: KPrimeBacktest, holdBars, maxEvaluations: 240,
        feeBpsPerSide: 10, slippageBpsPerSide: 5
      }) : {
        ready: false, status: 'BLOCKED BY DATA QUALITY',
        reason: 'Strategy League is withheld because the candle trust status is ' + trust.status + '.',
        rankings: []
      };
      renderLeague(league);
      let shadowStorage = null;
      try { shadowStorage = window.localStorage; } catch (_) {}
      const shadow = KPrimeShadowMode.process({
        storage: shadowStorage, symbol, timeframe: interval, candles: result.candles,
        signal, strategies, regime, trust, atr: indicators.latest.atr,
        maxHoldBars: holdBars, intervalMs: KPrimeHistory.INTERVAL_MS[interval],
        backtestEngine: KPrimeBacktest, asOfMs: Date.now()
      });
      renderShadow(shadow);
      const backtestRun = trust.ready
        ? runBacktest(result.candles, holdBars)
        : { summary: KPrimeBacktest.summarizeTrades([]), stride: 0, blocked: true };
      const backtest = backtestRun.summary;
      set('regime', regime.regime);
      set('regime-detail', regime.reason);
      set('signal', evidence.effectiveSignal);
      set('signal-detail', 'Core engine: ' + signal.signal + ' · ' +
        (trust.status === 'BLOCKED' ? 'Blocked by data quality. ' : '') +
        (signal.reason || 'No current signal reason available.'));
      set('best', strategies.bestSetup ? strategies.bestSetup.name : 'No setup');
      set('best-detail', strategies.bestSetup
        ? strategies.bestSetup.direction + ' · Alignment ' + strategies.bestSetup.alignmentScore + '/100'
        : strategies.status);
      renderStrategies(strategies);
      renderBacktest(backtest);
      if (backtestRun.blocked) $('sample-note').textContent = 'Backtest withheld because Data Trust is BLOCKED.';
      set('data-info', symbol + 'USDT · ' + intervalLabel(interval) + ' · ' + result.candleCount +
        ' closed candles · ' + result.pageCount + ' pages · ' + (result.provider || 'public exchange feed') +
        ' · backtest signal sampling every ' + backtestRun.stride + ' candle(s)' +
        (result.truncated ? ' · requested history truncated by page limit' : '') +
        ' · Data Trust: ' + trust.status + ' (' + trust.score + '/100)' +
        ' · Strategy League: ' + league.status +
        ' · Shadow: ' + shadow.pendingCount + ' pending / ' + shadow.closedCount + ' closed');
      setStatus(trust.status === 'BLOCKED'
        ? 'Research loaded, but data trust is BLOCKED. Signals, Strategy League and backtest promotion are withheld.'
        : 'Research complete. Historical results are simulations, not a forecast.');
    } catch (error) {
      setStatus(error && error.message ? error.message : 'Research could not be completed.', true);
    } finally {
      button.disabled = false;
    }
  }

  async function loadBenchmark() {
    const host = $('benchmark');
    try {
      const base = 'https://data-api.binance.vision/api/v3/';
      const [infoResponse, tickerResponse] = await Promise.all([
        fetch(base + 'exchangeInfo'), fetch(base + 'ticker/24hr')
      ]);
      if (!infoResponse.ok || !tickerResponse.ok) throw new Error('Public market benchmark unavailable.');
      const [info, tickerRows] = await Promise.all([infoResponse.json(), tickerResponse.json()]);
      const coins = {};
      const tickers = {};
      info.symbols.filter(item => item.status === 'TRADING' && item.quoteAsset === 'USDT')
        .forEach(item => {
          coins[item.baseAsset] = true;
        });
      tickerRows.forEach(item => {
        if (item.symbol && item.symbol.endsWith('USDT')) {
          const symbol = item.symbol.slice(0, -4);
          tickers[symbol] = {p:Number(item.lastPrice),v:Number(item.quoteVolume)};
        }
      });
      const ranked = KPrimeBenchmark.rankLiquidAssets(coins, tickers, 5);
      host.replaceChildren();
      ranked.forEach(item => {
        const button = document.createElement('button');
        button.className = 'coin';
        button.type = 'button';
        button.textContent = item.symbol + ' · ' + (item.quoteVolume >= 1e9
          ? (item.quoteVolume/1e9).toFixed(2)+'B'
          : item.quoteVolume >= 1e6 ? (item.quoteVolume/1e6).toFixed(1)+'M'
          : (item.quoteVolume/1e3).toFixed(1)+'K') + ' USDT';
        button.addEventListener('click', () => {
          const selector = $('symbol');
          if (![...selector.options].some(option => option.value === item.symbol)) {
            const option = document.createElement('option');
            option.value = item.symbol;
            option.textContent = item.symbol;
            selector.append(option);
          }
          selector.value = item.symbol;
          runResearch();
        });
        host.append(button);
      });
      if (!ranked.length) host.textContent = 'No liquid markets returned by the provider.';
    } catch (error) {
      host.textContent = error && error.message ? error.message : 'Benchmark unavailable.';
    }
  }

  $('research-form').addEventListener('submit', event => {
    event.preventDefault();
    runResearch();
  });
  ['risk-equity', 'risk-pct', 'risk-leverage', 'risk-exposure', 'risk-fees', 'risk-slippage'].forEach(id => $(id).addEventListener('input', refreshRiskPlan));
  loadBenchmark();
  runResearch();
})();
