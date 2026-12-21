# K-CYPHER

K-CYPHER is a browser-based cryptocurrency market-analysis dashboard. The site is hosted with GitHub Pages and the companion Android project wraps the same website in a WebView.

## What it includes

- Market prices and candle data from public exchange endpoints, with fallback providers.
- Technical indicators and chart-based analysis, including EMA, RSI, MACD, VWAP, support/resistance and market-structure estimates.
- Watchlists and price alerts stored locally in the browser.
- Practice trading, a journal and automated **simulated** practice mode.
- Embedded TradingView charts and third-party crypto news feeds.

## Important limitations

- This is an educational analysis tool, not an exchange or brokerage.
- No signal, confidence score, stop/target estimate, backtest or practice result guarantees future performance.
- Practice balances and journals are local to the browser/device unless a future sync service is explicitly added.
- Market data and news rely on third-party services; data can be delayed, inconsistent or unavailable.
- The Android app is a WebView wrapper. It requires an internet connection and displays the published website.

Never enter exchange passwords, API keys, recovery phrases or payment details into this project. Do not use the practice features as evidence that a live strategy is profitable.

## Repositories

- Website: [K-CYPHER](https://github.com/kohinoorprime/K-CYPHER-)
- Android wrapper: [KOHINOOR-CYPHER-ANDROID](https://github.com/kohinoorprime/KOHINOOR-CYPHER-ANDROID-)
- Live website: [Open K-CYPHER](https://kohinoorprime.github.io/K-CYPHER-/)

## Development

The current website is a static single-page HTML application in `index.html`. GitHub Pages serves the repository root. Keep changes backward-compatible with static hosting unless the deployment architecture is deliberately changed.

Before merging changes, review the diff and test the site in a desktop browser and on a real Android device. Verify market-data failure/offline states, chart rendering, watchlists, alerts, practice-mode accounting, navigation and news links.

## Android build

The Android project and APK workflow are maintained in the separate Android repository linked above. The current Actions workflow creates a debug APK artifact for testing; a signed release build needs a separately managed signing process.
