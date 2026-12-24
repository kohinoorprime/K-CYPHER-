# K-CYPHER Unified System — Automation Feature

## Goal
Deliver the Automation feature inside the existing K-CYPHER main dashboard. It is not a separate page, application, login, navigation system or backend. Android currently hosts the same Web dashboard, so it receives this same integrated feature without a duplicate implementation.

## Existing architecture constraints
- Web is a static HTML dashboard with existing Supabase browser integration and GitHub Actions checks.
- Android is a Kotlin WebView wrapper loading the hosted Web dashboard.
- Reuse the existing Supabase project and account model. Do not duplicate authentication or the existing sync bridge.
- New user-owned records must have Row Level Security and owner-scoped policies. Never ship a Supabase service-role key to a browser or APK.
- Preserve the approved logo, current dashboard features, and existing workflows.

## Eight modules
1. **GitHub Automation:** CI results, repository checks, pull-request summaries and build status. Actions must be scoped to the approved repositories.
2. **Web Automation:** scheduled availability and deployment health checks. Enable provider-specific deployment checks only after the hosting provider is verified.
3. **Android Automation:** APK build and test status; release publication remains a separately approved action.
4. **Trading Automation:** informational scanner and user-configured alerts for EMA 9/21, RSI, MACD and VWAP. No exchange credentials and no automated order execution.
5. **K-MIND Automation:** indexing and learning refresh with reviewable output; no autonomous source-code or personal-data edits.
6. **Community Automation:** spam/abuse flagging and moderation queue. Human review is required before account restrictions.
7. **Security Automation:** health checks, secret-safe logs, backup verification and alerting. Never record passwords, tokens or private keys.
8. **System Control:** run history, audit events, permission checks, and explicit pause/resume controls.

## Unified Trading Studio
Practice Trading, Auto Demo BOT, C-H2 AI analysis, and Trade Journal are launched from one Trading Studio navigation entry. The existing mode implementations and their stored practice data are preserved; this change consolidates entry/navigation and provides an in-panel return path. The Studio explicitly identifies activity as simulated and does not connect to exchange order execution.

## AI intelligence roadmap
The same dashboard panel also groups eight planned AI capabilities: AI Market Brain, Smart Signal Engine, Risk Intelligence, Strategy Backtesting, Whale & Volume Intelligence, News & Sentiment AI, AI Trading Coach, and Smart Coin Scanner. These are explicitly marked planned until reliable data sources, permissions, implementation, and tests confirm they are operational. AI outputs remain educational and informational; they do not execute trades or direct users to place trades.

## Delivery sequence
- Phase A: integrate the Automation panel into the existing main dashboard and navigation (this PR).
- Phase B: authenticated module registry and per-user preferences using existing Supabase integration.
- Phase C: GitHub/Web/Android read-only status integrations.
- Phase D: market alerts and K-MIND scheduled tasks.
- Phase E: community review queue and security monitoring.
- Phase F: end-to-end Web and Android verification.

## Operational rules
- Every integration must display its real state: connected, pending, paused, failed, or unavailable.
- Never label a module live until a successful source-backed check confirms it.
- No deployment, release, trade, ban, deletion, or schema migration without the required explicit approval.
- Keep all changes additive and backward-compatible. Do not merge or deploy this foundation until CI and review are complete.
