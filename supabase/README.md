# K-CYPHER Supabase Edge Functions — AdMob Reward SSV

This directory contains source code only. It has **not** been deployed to the live Supabase project, and the reward SQL has **not** been applied. Shared key helpers support current named Supabase API key maps and legacy JWT-based variables.

## Functions

- `reward-attempt` — authenticated POST endpoint. It validates the caller's Supabase session, expires that user's stale attempt, then creates one 30-minute pending attempt and returns a server-generated UUID nonce. It also supports cancelling an unshown/abandoned pending attempt.
- `admob-ssv` — public Google callback endpoint. It preserves the raw signed query bytes, fetches Google's verifier keys, verifies ECDSA/SHA-256, then calls the atomic database redemption RPC.
- `reward-entitlement` — authenticated endpoint to read active duration grants / remaining single-signal credits, and atomically consume one verified single-signal grant. The consumed grant persists the exact symbol/timeframe/signal/candle context so a WebView reload does not erase an already-unlocked signal.

The Android rewarded-ad integration loads the ad with `rewardedAdUnitId` and must set both SSV fields before showing the ad:
- `user_id`: the authenticated Supabase user UUID returned by `reward-attempt`.
- `custom_data`: the server-issued `claimNonce`.

The client callback alone must never unlock access. The app should refresh the user's reward claims from Supabase after the server callback is recorded.

## Required server secrets

Set these in Supabase Edge Function secrets (never in HTML, Android resources, or Git):

- `SUPABASE_URL` — Supabase project URL.
- `SUPABASE_PUBLISHABLE_KEYS` (preferred named-key JSON map, using the `default` entry), or legacy `SUPABASE_ANON_KEY` / singular `SUPABASE_PUBLISHABLE_KEY` — used with the caller's bearer session to validate the user through Auth.
- `SUPABASE_SECRET_KEYS` (preferred named-key JSON map, using the `default` entry), or legacy `SUPABASE_SERVICE_ROLE_KEY` / singular `SUPABASE_SECRET_KEY` — server-only database access. Never ship it to clients. Opaque `sb_secret_` keys are sent only in the `apikey` header; legacy service-role JWTs use both `apikey` and `Authorization`.
- `ADMOB_REWARDED_AD_UNIT_ID` — Android SDK ad unit identifier used by the app (the normal `ca-app-pub-…/…` format).
- `ADMOB_SSV_AD_UNIT_ID` — the exact `ad_unit` value expected in Google's signed SSV query callback.
- `ADMOB_SSV_REWARD_ITEM` — must exactly match the reward item configured on the AdMob rewarded ad unit.
- `ADMOB_SSV_REWARD_AMOUNT` — must exactly match the configured reward amount.
- `K_CYPHER_ALLOWED_ORIGINS` — optional comma-separated browser origins; defaults to `https://kohinoorprime.github.io`.

Use one AdMob rewarded ad unit configured with a neutral reward (for example `kcypher_unlock`, amount `1`). The selected entitlement (one signal, 30 minutes, 1 hour, or 24 hours) is derived from the server-created attempt, never from client callback input.

Important: `ADMOB_SSV_AD_UNIT_ID` must match the AdMob callback's `ad_unit` parameter, not the Android SDK's full `ca-app-pub-…/…` value. Confirm the exact callback value from a legitimate AdMob test callback before configuring it. The API returns the separate `ADMOB_REWARDED_AD_UNIT_ID` as `rewardedAdUnitId` for the SDK loader.

## Deployment configuration

`supabase/config.toml` sets:
- `admob-ssv`: `verify_jwt = false`, because Google does not send a Supabase user JWT. The handler verifies Google's ECDSA signature itself.
- `reward-attempt`: `verify_jwt = true`, because only signed-in users may create attempts.

Do not turn off JWT verification for `reward-attempt`. Do not add a public client route for the database RPC.

## Database prerequisite

Review `database/reward-claims-schema.sql` in PR #46. It creates the private pending-attempt table, the user-readable verified-grant ledger, RLS, and an invoker-rights atomic RPC restricted to `service_role`.

The live project has not received this SQL. Before applying:
1. Initialize/validate the repo's Supabase CLI project and generate a timestamped migration with `supabase migration new reward_claims_ledger`.
2. Move the reviewed SQL into that generated migration.
3. Review the RLS, role grants, and function permissions.
4. Apply only after explicit production approval, then run the documented read-only verification query and Supabase security/performance checks.

## SSV verification properties

- Google callback parameters are verified in their original order and byte representation; do not reconstruct the signed string from decoded query parameters.
- ECDSA signatures are converted from DER to WebCrypto's P-1363 form before SHA-256 verification.
- Public keys come from Google's official verifier-key endpoint and are cached for less than 24 hours.
- The callback must include a valid server-issued nonce and authenticated user UUID.
- The database RPC locks the attempt row, checks expected ad-unit/reward configuration and expiry, then inserts exactly one grant.
- Unique transaction ID and nonce constraints plus the atomic RPC make valid retries idempotent.
- A pending attempt can exist only once per user.
- No exchange orders, wallet balance, cash rewards, or production AdMob IDs are used.

## Not yet included

- Android SDK rewarded-ad loading and SSV option wiring.
- Web reward/unlock interface.
- Android rewarded ad presentation/SSV options and entitlement status/one-signal consumption endpoints are in the draft branch; end-to-end wiring and device validation remain pending.
- AdMob dashboard callback configuration and live SSV validation.
- Production secret configuration or Edge Function deployment.
