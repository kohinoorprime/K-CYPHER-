# K-CYPHER Backend

Shared Cloudflare Worker API foundation for K-CYPHER Web and Android.

## Implemented routes

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/api/price?symbol=BTCUSDT` | Public Binance spot price, edge cached |
| GET | `/api/v1/me/watchlist` | Read signed-in user's watchlist |
| PUT | `/api/v1/me/watchlist` | Replace signed-in user's watchlist |
| GET | `/api/v1/me/alerts` | Read signed-in user's alerts |
| PUT | `/api/v1/me/alerts` | Replace signed-in user's alerts |
| GET | `/api/v1/me/settings` | Read signed-in user's settings |
| PUT | `/api/v1/me/settings` | Replace signed-in user's settings |

The three `/api/v1/me/*` resources require a Firebase Authentication ID token:
`Authorization: Bearer <Firebase ID token>`.

## Required Cloudflare configuration

1. Create a Cloudflare D1 database named `k-cypher`.
2. Set the D1 binding name to `DB` in Worker settings (or use the provided Wrangler example).
3. Set Worker variable `FIREBASE_PROJECT_ID` to the Firebase project ID used by the K-CYPHER clients.
4. Apply `migrations/0001_initial.sql` to the D1 database.
5. Deploy the Worker only after reviewing the configuration and testing in a non-production environment.

Firebase project ID is configuration, not a secret. Never commit service-account JSON, private keys, access tokens, passwords, or exchange credentials.

## Local setup

1. Install Node.js 22 and Wrangler.
2. Copy `wrangler.toml.example` to `wrangler.toml`.
3. Replace the D1 database ID and configure the Firebase project ID as a local Worker variable.
4. Run `npx wrangler d1 migrations apply k-cypher --local`.
5. Run `npx wrangler dev`.
6. Check `/health` and `/api/price?symbol=BTCUSDT`.
7. Sign in through the configured Firebase client, obtain an ID token, and test the authenticated routes.

## Security notes

- The Worker verifies Firebase ID-token RS256 signatures using Google's published Secure Token JWK set and validates issuer, audience, subject, and time claims.
- User data is always queried and mutated using the verified Firebase UID from the token, never a UID supplied by the client.
- Request bodies are limited to 16 KiB; watchlists and alerts are limited to 100 records.
- No password is stored in D1. Firebase Authentication owns credentials.
- This API does not execute trades and public market data is informational only.
- Before production, add rate limiting, monitoring, stricter schema/product-specific validation, backup/restore procedures, and integration tests. Configure allowed web origins explicitly if the deployment domain changes.

## Client integration

Clients must pass the current Firebase ID token in the Authorization header. Do not send passwords to this Worker. Do not connect the live Web or Android app until the Worker is deployed and its environment is verified.
