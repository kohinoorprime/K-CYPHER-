# K-PRIME Complete Trading Suite — Master Implementation Blueprint

Status: approved implementation direction; staged delivery plan  
Target branch: `upgrade/kprime-complete-trading-suite`  
Baseline: `main` at `57acf057ebed931916eb4a6185911457a6213114`  
Product boundary: educational market analysis, research and simulation first. No live exchange execution is included in this plan.

## 1. Product and engineering rules

1. Preserve the current K-CYPHER website, black/gold identity, mobile layout, Android WebView compatibility, watchlists, alerts, Supabase user data, and current working workflows.
2. Extend the existing K-PRIME modules. Do not create a second signal engine, duplicate an indicator calculation, or replace a working chart without parity tests.
3. Every analysis must declare its market, exchange/source, symbol, timeframe, candle-close status, timestamp, and data freshness.
4. No look-ahead: a signal at candle N may use only data available through the close of N. Simulated entry is on a later tradable price, not the same candle close unless explicitly justified and modeled.
5. Separate facts, rules, heuristic scores, calibrated probabilities, and AI-generated explanations. Never label a heuristic score as a win probability.
6. Missing, stale, conflicting, or partial data must produce an explicit unavailable/blocked state, not a fabricated signal.
7. Backtests must include realistic fees, spread, slippage, funding where relevant, gaps, ambiguous intrabar fills, and incomplete-horizon handling.
8. Paper mode is the default for every strategy. No private exchange API keys, withdrawal permissions, secret keys, or automated live orders are added.
9. All new pure calculation modules must be deterministic, dependency-light, documented and covered by Node tests before UI integration.
10. Use free/public data sources first, respect rate limits and licensing, and show provider/source health. Do not silently introduce paid APIs or server costs.

## 2. Existing foundation found in the repository

The following modules already exist and should be extended rather than rebuilt:

| Area | Current repository foundation | Work still required |
|---|---|---|
| Main market UI / charts / Top 100 | `index.html` and its market-data/chart layer | Add new panels through the existing navigation and shared market data; avoid a second scanner |
| Core signal engine | `backend/k-prime-engine.js` | Add validated feature inputs and explainable votes; preserve its BUY/SELL/HOLD behavior until parity tests pass |
| Rule strategies | `backend/kprime-strategies.js` | Expand the library, version every rule set, and validate by regime |
| Market regimes | `backend/kprime-regime.js` | Add more granular volatility/trend/range transitions and multi-timeframe context |
| Historical data | `backend/kprime-history.js` | Add provider metadata, gap checks, candle finality and data-quality status |
| Backtesting | `backend/kprime-backtest.js` | Expand to walk-forward, out-of-sample, Monte Carlo, benchmark and robustness analysis |
| Research UI | `k-prime-research.html`, `backend/k-prime-research.js` | Add modular tabs and accessible mobile panels |
| Paper trading | `backend/kprime-paper.js`, `backend/k-prime-paper-adapter.js` | Add portfolio-level limits, fees/funding, audit trail and deterministic replay |
| Benchmark | `backend/kprime-benchmark.js` | Extend market/strategy benchmarks and report comparisons |
| K-MIND | `k-mind.html`, `k-mind-chat.html`, `backend/kmind-*.js` | Use it for explanations/learning, not as an unverified source of market facts |
| Data storage / auth | `backend/supabase-client.js`, `backend/supabase-app-bridge.js`, Supabase RLS | Add versioned, user-scoped research settings only after schema review; preserve all existing rows |
| Quality checks | `.github/workflows/quality-check.yml`, `scripts/test-*.mjs` | Require unit, integration, data-quality and browser checks for each new module |

### Existing limitations to keep visible

- Current engine uses EMA 9/21, RSI, MACD, VWAP, ATR, volume and momentum inputs. Its confidence is heuristic, not a calibrated win probability.
- The regime module already classifies trending up/down, range/sideways, high volatility, transition/mixed, and insufficient/invalid data.
- The strategy evaluator already checks Trend Following, Breakout + Volume, Trend Retest, Momentum Pullback and Range Reversion.
- Backtesting and paper-trading foundations already exist; extend them with costs and validation rather than duplicating them.
- Current product documentation says the app is informational/simulation-only and does not place exchange orders.

## 3. Complete requested feature inventory and intended placement

Legend: `EXISTING BASE` means a foundation is present, not that every listed sub-feature is complete. `PLANNED` means it still needs implementation and tests.

### Module 01 — Technical Indicators

Placement: `backend/kprime-indicators.js`; shared calculation API used by the main chart, signal engine, screener and research page.

- Moving averages: EMA 9/21/50/100/200; SMA; WMA.
- Momentum/oscillators: RSI, MACD, Stochastic RSI, CCI, MFI, ROC, Williams %R, Aroon.
- Volatility: ATR, Bollinger Bands, Keltner Channels, Donchian Channels.
- Trend/direction: ADX with +DI/-DI, Parabolic SAR, Ichimoku Cloud, Supertrend.
- Volume: VWAP, OBV, Chaikin Money Flow (CMF).
- Output contract: warm-up values are null; each series records parameters and source window; no silent zero-fill.
- Acceptance: deterministic reference fixtures, flat-market edge cases, zero-volume behavior, insufficient history, and parity checks against current EMA/RSI/MACD/VWAP/ATR before replacing any existing calculation.

### Module 02 — Candlestick Pattern Recognition

Placement: `backend/kprime-patterns.js`; chart overlays and signal explanations consume structured pattern objects.

- Doji, Long-Legged Doji, Dragonfly Doji, Gravestone Doji.
- Hammer, Inverted Hammer, Hanging Man, Shooting Star.
- Bullish/Bearish Engulfing, Morning Star, Evening Star.
- Three White Soldiers, Three Black Crows, Piercing Line, Dark Cloud Cover.
- Bullish/Bearish Harami, Tweezer Top/Bottom, Marubozu.
- Three Inside Up/Down, Three Outside Up/Down, Rising/Falling Three Methods, Spinning Top.
- Every pattern states its candle count, body/wick ratios, direction, context requirement, confirmation rule and invalidation level.
- Acceptance: distinguish a raw shape from a confirmed setup; no pattern may claim a reversal from a single candle without required context.

### Module 03 — Strategy Library

Placement: expand `backend/kprime-strategies.js`; definitions and settings appear in Research > Strategy Lab.

- EMA crossover; Golden Cross/Death Cross; EMA pullback; RSI reversal; MACD crossover; VWAP reclaim/rejection.
- Supertrend; Bollinger mean reversion; Ichimoku; ADX trend filter; momentum; mean reversion.
- Breakout/retest; support-resistance bounce; range trading; volume breakout; Donchian breakout.
- Multi-timeframe confirmation; Fibonacci retracement; divergence; trend following; volatility breakout.
- Each strategy has a stable ID, version, timeframe, regime allow-list, entries, exits, stop logic, parameters, fees assumptions, sample size, and validation status.
- Acceptance: all strategies use the same candle/data contract and common backtest simulator; no strategy receives a special optimistic fill assumption.

### Module 04 — Smart Money Concepts (SMC)

Placement: `backend/kprime-smc.js`; overlays in Chart > Structure and details in Research > Market Structure.

- BOS (Break of Structure); CHoCH (Change of Character); MSS (Market Structure Shift).
- Order Blocks (OB); Fair Value Gaps (FVG); Inverse FVG (IFVG).
- Liquidity sweeps; Buy-Side Liquidity (BSL); Sell-Side Liquidity (SSL).
- Equal Highs/Lows; inducement; mitigation blocks; breaker blocks; rejection blocks.
- Premium, Discount and Equilibrium zones.
- Acceptance: pivots must be confirmed only after the configured right-side bars close; mark confirmation delay; distinguish wick sweep from candle-close break; label zones as candidate/mitigated/invalidated. No repainting of a confirmed historical event.

### Module 05 — Market Structure and Price Action

Placement: `backend/kprime-market-structure.js`; chart overlays and strategy filters.

- Higher Highs, Higher Lows, Lower Highs, Lower Lows (HH/HL/LH/LL).
- Support/resistance; trendlines; channels; pivot points; Fibonacci retracements/extensions.
- Supply/demand zones; consolidation; breakout/retest; swing highs/lows.
- Compression and range expansion.
- Acceptance: swing/pivot confirmation rules and zone expiry must be explicit; drawings must use confirmed history and must not shift after the fact.

### Module 06 — AI and Machine Learning

Placement: research-only service boundary under `backend/ai/` (or a separately deployed service only after budget and hosting review). Browser code must remain light.

- Model families to evaluate: Logistic/linear baselines, Random Forest, XGBoost, LightGBM, LSTM, GRU, Transformer, Reinforcement Learning.
- Ensemble models; online-learning experiments; probability calibration; feature engineering; model evaluation.
- Walk-forward training; anomaly detection; market-regime detection; strategy ranking; risk scoring.
- SHAP/feature attribution; concept-drift monitoring.
- Acceptance: first benchmark simple baselines before deep learning; strictly time-ordered splits; no random shuffle of time-series labels; no target leakage; model/version/data-window logged. AI output remains advisory and paper-only.
- Important architecture decision: static GitHub Pages should not train large models in the browser. Use lightweight deterministic inference in the UI; heavy training is deferred until a free/reliable execution environment is verified.

### Module 07 — Volume and Order Flow

Placement: `backend/kprime-orderflow.js`; separate data adapter for provider-supplied trades/order books; chart and Market Intelligence panels.

- Volume Profile: Fixed Range, Visible Range, Point of Control (POC), Value Area High/Low (VAH/VAL).
- Cumulative Volume Delta (CVD); buy/sell volume; delta; order-book imbalance; bid/ask spread.
- Footprint, order-book depth, large trades and volume spikes.
- Open Interest; funding rates; liquidation data; long/short ratio; taker buy/sell ratio.
- Acceptance: OHLCV-derived approximations must be explicitly labelled as estimates; true bid/ask/order-book metrics require a suitable provider. Never invent unavailable historical order-flow data.

### Module 08 — Risk Management

Placement: new pure `backend/kprime-risk.js`; consumed by strategies, backtests and paper trading, never by visual UI alone.

- Stop Loss; Take Profit; trailing stop; ATR stop; risk/reward.
- Position sizing; risk per trade; max daily loss; max drawdown; portfolio risk/exposure.
- Leverage and liquidation-distance warnings; correlation-aware exposure.
- Consecutive-loss protection; cooldown; capital allocation; volatility-adjusted risk; emergency lock.
- Acceptance: reject invalid sizing, stale prices, excessive exposure and missing stop data; show gross and net risk; all overrides logged. No execution control is exposed in this phase.

### Module 09 — Backtesting and Validation

Placement: extend `backend/kprime-backtest.js`, `backend/k-prime-research.js` and Research > Validation.

- Historical, multi-timeframe and strategy-comparison backtests.
- Walk-forward optimization; out-of-sample evaluation; Monte Carlo resampling.
- Parameter optimization: grid, random and Bayesian methods, with search budget and overfit warning.
- Fees, slippage, spread, funding, gaps, stop/target behavior, partial fills where data supports them.
- Equity curve; win rate; profit factor; net profit; expectancy; drawdown.
- Sharpe, Sortino, Calmar; R multiple; recovery factor; trade distribution; benchmark; robustness; paper trading.
- Acceptance: keep train/validation/test periods separate; report number of trials and selected parameters; include benchmark and buy/hold comparison; never choose the best result on the final test set. Small samples stay labelled provisional.

### Module 10 — Market Intelligence

Placement: extend `intelligence.html` and Research > Market Context; data through explicit provider adapters.

- Global market overview; BTC/ETH dominance; total market cap and volume.
- Fear & Greed; correlations; altcoin index.
- Exchange netflow; whale tracking; stablecoin supply.
- Funding; liquidation heatmap; sentiment; economic calendar.
- Fed decisions, inflation releases and news sentiment.
- Acceptance: every metric shows provider, timestamp, freshness and methodology; news/event sentiment is labelled as third-party interpretation, not fact.

### Module 11 — Alerts

Placement: existing alert engine in `index.html` and `backend/` shared alert evaluation; retain existing watchlist and settings storage.

- BUY/SELL/HOLD state changes; EMA, RSI, MACD, volume.
- Target/stop proximity; breakout; support/resistance; FVG; liquidity sweep.
- Funding and liquidation thresholds; whale activity; news/event; strategy status change; risk warnings.
- Delivery channels: push, Telegram, email and in-app, subject to user opt-in and provider availability.
- Acceptance: deduplication, cooldowns, quiet hours, permission checks, retry state and audit history. No false promise that push delivery is guaranteed.

### Module 12 — Portfolio and Trade Journal

Placement: existing paper-trading and journal flows; user-owned records through Supabase RLS and local fallback.

- Portfolio overview; practice capital; balances; asset allocation; P&L.
- Entry price; trade history; journal; notes; screenshots.
- Strategy/month/week/day performance calendar.
- Exposure and benchmark comparison.
- Acceptance: keep simulated trades visibly separate from real exchange holdings; use append-only trade events where possible; preserve existing `prac` and `journal` fields and all user rows during schema evolution.

### Module 13 — Professional Tools

Placement: existing chart and K-PRIME shell navigation; do not add duplicate menus.

- Multi-chart layout; multi-timeframe (MTF) view; bar replay.
- Drawing tools; trendlines; Fibonacci drawing.
- Alerts; watchlist; Top 100 scanner; screener.
- Custom indicator/strategy builder with safe parameter bounds.
- Signal history and explanation; dashboard; heatmap; correlation matrix.
- Calendar; market session clock; CSV/PDF reports.
- Acceptance: mobile-first layout, keyboard/touch accessibility, saved layouts per user, and graceful fallback when a browser/chart feature is unsupported.

### Module 14 — Exchange and Market-Data Integrations

Placement: `backend/market-data/` provider adapters; one normalized market-data contract used across all consumers.

- Exchange market sources to evaluate: Binance, Coinbase, Kraken, OKX, Bybit, KuCoin, Bitget, Gate.io.
- Aggregated market data: CoinGecko, CoinMarketCap, CryptoCompare.
- CCXT as a possible adapter library after bundle/license/hosting review.
- REST polling and WebSockets; OHLCV; provider health and exchange status.
- Acceptance: adapter-specific rate limits, retry/backoff, cache, source attribution, clock normalization, duplicate/gap detection and provider failover. Public market data first; account trading endpoints are explicitly out of scope.

### Module 15 — Security, Reliability and Operations

Placement: shared market-data validation, Supabase policies, CI workflows and application diagnostics.

- API key encryption only if a later approved server-side integration ever requires it; never put secrets in browser code or APK.
- No frontend secrets; authentication; RLS; session handling.
- Rate limits; error handling; input validation.
- Duplicate signal prevention; timestamp validation; data health.
- Backup/recovery; audit logs; permissions; dependency and supply-chain scans.
- Acceptance: secret scanning, RLS tests, permission checks, structured diagnostics without personal data or credentials, and documented recovery procedures.

## 4. Additional ideas recommended for K-CYPHER

These are additions beyond the requested inventory and are intended to make the platform more trustworthy rather than simply larger.

1. **K-PRIME Data Trust Score:** one visible quality state derived from candle freshness, missing bars, source agreement, volume validity, exchange status and timeframe alignment. A low score blocks signals.
2. **Unified Feature Registry:** indicator/pattern/SMC values are calculated once, tagged with their settings and reused by chart, screener, strategy, AI and backtest. This prevents contradictory indicator values.
3. **Signal Evidence Card:** every BUY/SELL/HOLD result lists timeframe, closed-candle timestamp, supporting evidence, conflicting evidence, invalidation, risk and missing data.
4. **Regime-Aware Strategy League:** compare strategy versions inside trend/range/high-volatility regimes, not only by one overall win rate. Keep unseen test data locked.
5. **Shadow Mode:** new strategies and AI models run beside the current engine without affecting user-visible live signals until they pass independent research and paper tests.
6. **Market Event Guard:** calendar/event windows can flag unusual volatility and reduce or block new paper setups; no claim of predicting event direction.
7. **Signal and Model Version Ledger:** every result records engine version, strategy parameters, data provider, timeframe and feature version, enabling reproducible investigations.
8. **Provider Health and Cost Budget:** a status panel shows which feeds are live, delayed, rate-limited or unavailable, with cache/fallback behavior and no surprise paid dependency.
9. **Strategy Degradation Monitor:** detect when recent out-of-sample performance or data quality diverges from research expectations; automatically downgrade to observation-only, not auto-trade.
10. **Scenario Stress Lab:** run adverse spread/slippage/funding and gap scenarios so a strategy is not judged only under ideal market conditions.

## 5. Delivery phases and merge gates

### Phase A — Core data and analysis foundations
- Normalized candle schema, validation and provider metadata.
- Unified indicator library and parity tests.
- Candlestick patterns, market structure and SMC pure engines.
- Data Trust Score and feature registry.
- No main-page signal replacement until browser parity tests pass.

### Phase B — Strategy and signal intelligence
- Expand the strategy library using versioned definitions.
- Add regime-aware filters and MTF confirmation.
- Signal Evidence Card, conflict reporting and signal history.
- Add strategy scanner/ranking to Research, using shared Top 100 data.

### Phase C — Research-grade validation
- Extend backtest simulator and metrics.
- Walk-forward, out-of-sample, Monte Carlo and robustness reports.
- Parameter-search controls with overfit warnings.
- Compare against benchmark and paper-trading shadow mode.

### Phase D — Professional risk, portfolio and alerts
- Central risk module and account-level exposure limits.
- Portfolio, journal, performance calendar and correlation view.
- Deduplicated alerts and user-configured delivery channels.
- Mobile-first charts, replay and reports.

### Phase E — Market intelligence and external feeds
- Additional exchange/provider adapters.
- Order-flow and derivatives data only where the source provides genuine data.
- Event/news context with timestamps and provider attribution.
- Failover and data-health monitoring.

### Phase F — AI/ML research
- Baseline model, feature store and time-ordered evaluation.
- Calibration and explanation; then model ensemble experiments.
- More complex models only if they outperform simple baselines out-of-sample after costs.
- Drift monitoring and shadow mode before any UI promotion.

### Explicitly excluded until a separate security and deployment review
- Live exchange account connection and order execution.
- API keys, trading secrets, leverage changes or withdrawals.
- Automatic strategy deployment with real funds.
- Any paid feed or paid hosting without an explicit cost decision.

## 6. Definition of done for every feature

A feature is not complete merely because its name appears in a menu. It must have:

- A documented calculation/data contract and source metadata.
- Input validation, warm-up and missing-data behavior.
- Tests for normal, edge, malformed, stale and insufficient-data inputs.
- No-lookahead and candle-close validation where applicable.
- Unit tests plus integration/browser tests for the surface that uses it.
- Mobile and Android WebView smoke checks where UI is affected.
- Performance budgets and rate-limit behavior for data providers.
- Explicit status: implemented, partial, unavailable, or research-only.
- Updated user-facing help and a clear disclaimer where outputs may be mistaken for advice.

## 7. Current implementation status

This blueprint records the full requested inventory. It does not claim all features are already implemented. The existing modules listed in Section 2 are the starting point. Each phase will move items from PLANNED to IMPLEMENTED only after code, tests and browser integration pass. This branch is intentionally separate from `main`; merge/deployment happens only after review and green CI.
