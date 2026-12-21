# K-CYPHER Backend Foundation

This branch prepares a shared backend foundation for the K-CYPHER Web and Android clients.

## Included
- Cloudflare Worker API foundation with `GET /health` and public `GET /api/price`.
- D1 schema for user profiles, watchlists, alerts, and settings.
- A Wrangler configuration template.

## Security status
- No passwords are stored in D1. The planned identity key is a Firebase Authentication UID.
- User-data API routes deliberately return HTTP 503 until Firebase ID-token verification and D1 binding are implemented and tested.
- Do not add service-account JSON, private keys, API secrets, exchange credentials, or tokens to Git.
- Public market data is informational only; this API does not place trades or guarantee trading outcomes.

## Local setup
1. Install Node.js and Wrangler.
2. Copy `wrangler.toml.example` to `wrangler.toml`.
3. Create a Cloudflare D1 database and replace the placeholder database ID.
4. Place the SQL migration in `migrations/0001_initial.sql`.
5. Run `npx wrangler d1 migrations apply k-cypher --local`.
6. Run `npx wrangler dev` and check `/health` and `/api/price?symbol=BTCUSDT`.

## Deployment prerequisites
Cloudflare account access, D1 database creation, Worker deployment permissions, and Firebase project configuration are required. These are not provisioned by GitHub itself.

## Next implementation phase
1. Configure Firebase Auth and verify Firebase ID tokens in the Worker.
2. Implement authenticated, owner-scoped D1 CRUD for watchlist, alerts, and settings.
3. Add rate limits, request-size limits, schema validation, and automated API tests.
4. Connect Web and Android clients only after the API is deployed and verified.
