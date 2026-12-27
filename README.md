# K-CYPHER

K-CYPHER is an educational cryptocurrency market-analysis and community platform. The website is hosted on GitHub Pages; the companion Android app provides a native shell around the same website.

## What it includes

- Public crypto market prices and candle data with provider fallbacks, charts and watchlists.
- Technical analysis using EMA 9/21, RSI, MACD, VWAP, ATR and related market-structure context.
- BUY / SELL / HOLD analysis and risk levels. Scores are heuristic indicators, not calibrated probabilities.
- Practice trading, a simulated demo bot, trade journal and paper-trading research tools. These do not place exchange orders.
- K-MIND learning and AI-assisted analysis modules.
- One unified Crypto Community & Chat experience, including community discussion and private messages.
- Supabase authentication and account-scoped cloud synchronization for supported profile, watchlist, alerts, journal, practice and settings data.
- Optional rewarded-access infrastructure backed by AdMob Server-Side Verification (SSV).

## Important limitations

- K-CYPHER is an educational analysis tool, not an exchange, broker or investment adviser.
- No signal, confidence score, stop/target estimate, backtest or practice result guarantees future performance. Historical and paper results do not guarantee future outcomes.
- Practice and paper-trading features are simulations. No live exchange orders are sent.
- Market data and news rely on third-party services; data can be delayed, inconsistent or unavailable.
- Cloud features require a signed-in account and network access. Guest/device data may remain local.
- Production rewarded-ad access is not considered fully live until AdMob callback settings and server secrets are configured and an end-to-end verified callback is tested.

Never enter exchange passwords, API keys, recovery phrases or payment details into this project. Never commit private credentials or share them in chat.

## Repositories

- Website: [K-CYPHER](https://github.com/kohinoorprime/K-CYPHER-)
- Android wrapper: [KOHINOOR-CYPHER-ANDROID](https://github.com/kohinoorprime/KOHINOOR-CYPHER-ANDROID-)
- Live website: [Open K-CYPHER](https://kohinoorprime.github.io/K-CYPHER-/)

## Architecture

The website is a static GitHub Pages application. `index.html` hosts the dashboard and loads focused modules from `backend/`. Supabase provides authentication, account data, community services and Edge Functions. Keep changes compatible with static hosting unless the deployment architecture is deliberately changed.

Community discussion and private chat are presented as one product experience; do not split them into separate applications or duplicate navigation entries.

## Validation

Before merging code, review the diff and wait for the repository's Actions checks. Test desktop and mobile browsers, and verify the Android WebView separately. Important checks include market-data failure/offline states, chart rendering, watchlists and alerts, cloud sync, practice accounting, community posting and private messages, consent, rewarded-access status and navigation.

## Android build

The Android project and APK workflow are maintained in the separate repository. Ordinary Actions runs build a debug APK for testing. A signed production APK is built only by the tag-based release workflow after the required AdMob repository variables and Android signing secrets are configured.

## Supabase reward backend

The reward ledger migration is recorded as `20261227112823_reward_claims_ledger`. The `reward-attempt`, `reward-entitlement` and `admob-ssv` Edge Functions are deployed. The SSV callback verifies Google's signature before the database RPC can issue an entitlement. Custom AdMob reward secrets and the AdMob Console callback/reward settings still require configuration and end-to-end verification; see [supabase/README.md](supabase/README.md).
