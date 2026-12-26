# K-PRIME implementation and dependency audit

Audit baseline: `main` at the time this document was prepared. This is a non-destructive audit. No existing page, table, storage bucket, account record, logo, or trading data is deleted or migrated by this change.

## Repository architecture

- Web: static GitHub Pages application. `index.html` is the main application and contains market data, charts, the Top-100 screener, watchlists, alerts, and several embedded legacy workspaces.
- Android: Kotlin WebView wrapper that loads the published Web URL. Website feature changes flow into Android after Web publication; native APK changes are not required for ordinary website-only changes.
- Backend: shared Supabase browser client using the public publishable key; authenticated user data is stored in `public.user_data` with owner-scoped RLS.

## Keep / integrate dependencies

| Approved capability | Current source | Dependency / note |
|---|---|---|
| Live prices and coin cards | `index.html` market data layer | Public exchange ticker endpoints and the `COINS` / `LTK` runtime data |
| Top 100 / screener | `index.html` market ticker + `#kc-market-screener` | Shares `COINS` and `LTK`; do not confuse it with the separate legacy scanner UI |
| Charts / TradingView | `index.html` chart rendering and embed | Depends on selected symbol/timeframe and candle provider layer |
| Watchlist / alerts | `index.html`, local keys `kp_wl` / `kp_al` | Cloud bridge mirrors these into `user_data.watchlist` / `alerts` |
| CSV export / news | `index.html`, `intelligence.html` | Retain current export and public news/feed integrations |
| EMA / RSI / MACD | `index.html` `ema()`, `analyse()` and signal functions | Existing calculations are embedded in the main page; new pure engine is additive |
| VWAP | Existing analysis/scalping calculations in `index.html` | Must be reconciled with one canonical VWAP implementation before replacing any current output |
| Smart Signal Engine | `index.html` `analyse()`, `plan()`, `sltp()`, `evalSignals()` | Current C-H2 logic is coupled to simulated practice state and UI; do not remove until extracted and parity-tested |
| Backtesting | `index.html` `backtest()` | Current test uses the current timeframe candle cache and has no explicit fee/slippage model; replacement must preserve methodology transparency |
| K-MIND | `k-mind.html`, `k-mind-chat.html`, `backend/kmind-*.js` | Keep learning library, approved lessons, retrieval, and account access |
| News / sentiment | `index.html`, `intelligence.html` | Public feeds and Fear & Greed data are separate sources; distinguish unavailable from live |
| Profiles | `backend/profile-manager.js`, `user_data.profile`, `chat_profiles` | The profile manager uses `chat_profiles` and the `community-media` storage bucket for avatars; neither can be removed with community UI |
| Login / cloud sync | `backend/supabase-client.js`, `backend/supabase-app-bridge.js`, `public.user_data` | Bridge currently syncs `prac` and `journal` in addition to retained fields; schema and client compatibility must be handled before removing those fields |
| Moderation | Community report tables and report UI | Current moderation is content-report moderation, not a complete account-profile moderation console; scope needs to be redesigned if profiles/moderation is retained without community posts |
| Automation / security | `index.html` Automation panel, docs and GitHub workflows | Several entries are roadmap-only; show real connected / pending / unavailable status |

## Destructive candidates requiring explicit approval

These are candidate files or code regions only. They have not been deleted.

| Candidate | Current dependencies | Impact if removed without extraction |
|---|---|---|
| `index.html` legacy Trading Studio block (embedded script/UI around `vStudio`, `vPrac`, `vAuto`, `vAI`, `vJournal`) | `prac()`, `savePrac()`, `evalCoin()`, `plan()`, `backtest()`, local-storage keys and cloud sync bridge | Could remove or strand practice records, journals, C-H2 signal history, bot state and reusable indicator/backtest logic |
| `backend/supabase-app-bridge.js` practice/journal sync portions | `user_data.prac`, `user_data.journal`, local keys `kc_*_prac` / `kc_*_jr` | Removing the whole bridge would break sign-in state, cloud profile/watchlist/alert sync and realtime updates |
| `accuracy-lab.html` | Standalone CSV historical EMA test | Removing only this page is low runtime risk after checking all links, but its test entry in `scripts/check-html.mjs` must also be updated |
| `community.html`, `chat.html`, community section and scripts in `index.html` | `chat_profiles`, `community-media`, `community_reports`, community/chat tables, profile manager avatar reads | Removing pages is not equivalent to removing backend tables; profile display name/avatar currently uses shared chat profile table and storage bucket |
| `database/community-schema.sql`, `database/community-table-privileges-hardening.sql`, `database/community-report-indexes.sql` | Existing Supabase tables, policies, grants, realtime publication | These are migration/reference files, not disposable UI assets. Dropping tables or revoking grants can break profile images, reporting or existing data |
| `k-prime-shell.js` feature routing | Main menu selectors, embedded panels and standalone K-MIND / intelligence pages | Replacing routes without mapping every target can leave dead menu items or inaccessible retained features |

## Live Supabase dependency snapshot (read-only inspection)

Project `kohinoor-cypher` (`ojiuppelwaaqtrdhryly`) responded as `ACTIVE_HEALTHY`. The live schema confirms:

| Table | Rows at inspection | Relevance |
|---|---:|---|
| `user_data` | 2 | Keep; includes `prac`, `journal`, `profile`, `watchlist`, `alerts`, `settings` |
| `chat_profiles` | 2 | Keep; profile manager reads/writes display name and avatar reference |
| `chat_messages` | 0 | Private chat only; no message rows currently |
| `community_rooms` | 4 | Community feature |
| `community_posts` | 4 | Community feature; contains stored post image paths |
| `community_comments` | 0 | Community feature |
| `community_reports` | 0 | Content moderation / reports |
| `kmind_lessons` | 6 | Keep; K-MIND user learning data |
| `kmind_test_attempts` | 0 | Keep; K-MIND learning benchmark records |

All listed public tables had RLS enabled during inspection. The `chat_profiles` policies permit signed-in profile directory reads and own-profile create/update. The `user_data` policies are owner-scoped. Community content policies are separate from the K-MIND and user-data policies.

Private Storage buckets currently contain:
- `community-media`: 2 objects (1 avatar-path object and 1 other object). This bucket must not be deleted because the profile manager stores avatars here; the other object is likely community media and needs path-level review before any cleanup.
- `kmind-private`: 4 objects. Keep for K-MIND learning attachments.

These are live row/object counts at inspection time, not estimates. No data was modified.

## Important data preservation issue

The cloud bridge currently stores `prac` and `journal` in the same `user_data` row as profile, watchlist, alerts and settings. Removing Practice Trading / Trade Journal UI does not require dropping these JSONB fields. Preserve existing rows and stop writing unused fields only after a backwards-compatible migration plan. Do not delete existing user data.

## Android dependency

`Mainactivity.kt` loads the hosted website URL. Its current WebView, file chooser, updater, launcher assets and build workflow are independent of the web Trading Studio. No native Android file needs to be changed for the first web-only engine foundation. Preserve the approved launcher artwork and do not create an APK until a native change is required.

## Implementation delivered in this branch

- Added a standalone, deterministic K-PRIME analysis module for EMA 9/21, RSI 14, MACD 12/26/9, volume-weighted average price, ATR-based risk levels and a single BUY / SELL / HOLD output.
- Added a historical backtest routine that evaluates signals only on candles already available, enters on the next candle open, and treats a same-candle stop/target collision conservatively as a stop first.
- Added Node tests for bullish, bearish, HOLD, insufficient-data, missing-volume and backtest no-lookahead cases.
- Existing pages, scripts, database schemas, user records, Android files and logo assets remain unchanged.

## Not yet done

- The new engine is not yet wired into the live coin cards or the K-PRIME shell. This must be done only after browser parity tests against the existing `analyse()` output and verification of the candle timeframe / VWAP window.
- No old Trading Studio, community, chat, accuracy page or database object has been deleted.
- No Supabase migration, deployment, APK build, release, or live order execution was performed.
