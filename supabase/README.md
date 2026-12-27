# K-CYPHER Supabase services — authentication, cloud data and AdMob reward SSV

This directory contains the Supabase Edge Function source and project configuration for K-CYPHER.

## Live deployment status (checked 2026-12-27)

Supabase project `ojiuppelwaaqtrdhryly` is healthy. The reward ledger migration is applied as `20261227112823_reward_claims_ledger`.

The following Edge Functions are deployed and active:

| Function | JWT verification | Purpose |
|---|---:|---|
| `reward-attempt` | Required | Authenticated user creates/cancels a short-lived, server-issued reward attempt and nonce. |
| `reward-entitlement` | Required | Authenticated user reads verified entitlements and consumes a permitted single-signal grant. |
| `admob-ssv` | Disabled at gateway | Public AdMob callback; the handler verifies Google's ECDSA signature before calling the restricted database RPC. |

The reward-attempt and reward-entitlement functions require a valid Supabase user bearer token. The public SSV endpoint does not trust a client claim; it validates Google's signed callback itself.

Database checks confirmed RLS is enabled on both reward tables. Client roles cannot create or modify reward claims. Authenticated users can read only their own verified claims under RLS. The reward RPCs are executable only by `service_role`.

**Not yet verified as production-ready:** the custom AdMob secrets, AdMob Console SSV callback/reward configuration, a real verified test callback, and a signed Android production release. Do not describe ads as live or revenue-generating until those checks pass.

## Functions

- `reward-attempt` — validates the caller's Supabase session, enforces one pending attempt per user, expires/cancels stale attempts and returns a server-generated UUID nonce.
- `admob-ssv` — preserves the raw signed query bytes, fetches Google's verifier keys, verifies ECDSA/SHA-256, then calls the atomic `record_admob_reward_claim` RPC.
- `reward-entitlement` — reads active duration grants / remaining single-signal credits and atomically consumes one verified single-signal grant. The consumed grant retains the exact signal context so a WebView reload does not erase an already-unlocked signal.

The Android rewarded-ad manager sets both SSV fields before showing an ad:
- `user_id`: the authenticated Supabase user UUID returned by `reward-attempt`.
- `custom_data`: the server-issued `claimNonce`.

A client-side SDK callback such as `client_earned` is informational only. It must never unlock access. The web app must refresh entitlement state from Supabase after the signed SSV callback has been recorded.

## Edge Function secrets

Set the following values in Supabase Edge Function secrets, never in HTML, Android resources, Git or chat:

- `ADMOB_REWARDED_AD_UNIT_ID` — the full AdMob rewarded ad-unit ID used by the Android SDK.
- `ADMOB_SSV_AD_UNIT_ID` — the exact `ad_unit` value that AdMob sends in its signed SSV callback. Confirm it from an AdMob test callback; do not substitute the AdMob App ID or guess the value.
- `ADMOB_SSV_REWARD_ITEM` — must exactly match the Reward item configured on the AdMob rewarded ad unit.
- `ADMOB_SSV_REWARD_AMOUNT` — positive integer that must exactly match the configured reward amount.
- `K_CYPHER_ALLOWED_ORIGINS` — comma-separated allowed browser origins; for the GitHub Pages site use `https://kohinoorprime.github.io`.

The functions also require the Supabase project URL and supported server-side key configuration. The shared helper supports current named key maps (`SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_SECRET_KEYS`) and legacy publishable/anon and service-role variables. Keep the server/secret key server-side only; never expose it to a browser or APK.

Use one rewarded ad unit with a neutral reward item/amount. The selected K-CYPHER entitlement (one signal, 30 minutes, 1 hour or 24 hours) is derived from the server-created attempt, never from client callback input.

## AdMob callback

Configure this callback URL on the AdMob rewarded ad unit:

`https://ojiuppelwaaqtrdhryly.supabase.co/functions/v1/admob-ssv`

The SSV callback's `ad_unit`, `reward_item` and `reward_amount` values must match the server-side expected values. Use AdMob's test callback tooling to confirm the exact signed parameter values before enabling real production traffic.

## Database

The applied migration is mirrored in `database/reward-claims-schema.sql`. It creates:

- `public.reward_claim_attempts` — private pending/cancelled/expired/fulfilled attempt ledger.
- `public.reward_claims` — verified entitlement ledger, readable only by the owning authenticated user.
- `public.record_admob_reward_claim` — atomic, idempotent SSV redemption RPC.
- `public.consume_admob_single_signal` — atomic single-signal entitlement consumption RPC.

Do not expose these RPCs to anon or authenticated clients. The Edge Functions call them with the server role only.

## Deployment configuration

`supabase/config.toml` intentionally sets:
- `admob-ssv`: `verify_jwt = false`, because Google does not send a Supabase user JWT; the handler validates Google's signature.
- `reward-attempt`: `verify_jwt = true`.
- `reward-entitlement`: `verify_jwt = true`.

Do not disable JWT verification for the two user-facing functions, and do not add public client access to the database RPCs.

## Verification checklist

1. Configure all five custom AdMob/Supabase values above in Supabase Functions → Secrets.
2. Configure the AdMob SSV callback URL and confirm Reward item and amount.
3. Use AdMob's test callback and confirm the server ledger records one verified claim.
4. Confirm replayed transaction IDs/nonces do not create a second entitlement.
5. Confirm entitlement reads are account-scoped and one-signal grants are consumed atomically.
6. Build/install the signed Android release and test UMP, App Open frequency control, rewarded presentation and callback flow on a test device.
7. Check AdMob serving and policy status in AdMob Console. Never click production ads while testing.

No exchange orders, wallet balance, cash rewards or client-only reward grants are part of this system.
