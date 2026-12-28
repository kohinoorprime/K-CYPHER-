(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { candles: [], symbol: 'BTC', interval: '15m' };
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
      const regime = KPrimeRegime.analyze({candles:result.candles,timeframe:interval});
      const strategies = KPrimeStrategies.evaluate({candles:result.candles,regime,timeframe:interval});
      const signal = KPrimeEngine.analyze(result.candles);
      const indicators = KPrimeIndicators.calculate(result.candles);
      renderIndicatorMatrix(indicators);
      const backtestRun = runBacktest(result.candles, holdBars);
      const backtest = backtestRun.summary;
      set('regime', regime.regime);
      set('regime-detail', regime.reason);
      set('signal', signal.signal);
      set('signal-detail', signal.reason || 'No current signal reason available.');
      set('best', strategies.bestSetup ? strategies.bestSetup.name : 'No setup');
      set('best-detail', strategies.bestSetup
        ? strategies.bestSetup.direction + ' · Alignment ' + strategies.bestSetup.alignmentScore + '/100'
        : strategies.status);
      renderStrategies(strategies);
      renderBacktest(backtest);
      set('data-info', symbol + 'USDT · ' + intervalLabel(interval) + ' · ' + result.candleCount +
        ' closed candles · ' + result.pageCount + ' pages · ' + (result.provider || 'public exchange feed') +
        ' · backtest signal sampling every ' + backtestRun.stride + ' candle(s)' +
        (result.truncated ? ' · requested history truncated by page limit' : ''));
      setStatus('Research complete. Historical results are simulations, not a forecast.');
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
  loadBenchmark();
  runResearch();
})();
