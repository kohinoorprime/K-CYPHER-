# K-CYPHER Supabase Backend

Supabase is the shared backend for the K-CYPHER website and the Android WebView app.

## Connected Supabase project

- Project: `kohinoor-cypher`
- Region: `ap-south-1`
- Project URL: `https://ojiuppelwaaqtrdhryly.supabase.co`
- Project reference: `ojiuppelwaaqtrdhryly`

The browser client uses the project's **publishable** key. This key is intended for public clients. Never put a Supabase secret key, legacy service-role key, database password, or exchange credential in website or Android code.

## Existing database and security

The project already contains `public.user_data`, linked to `auth.users(id)`. Row Level Security is enabled. The four existing policies restrict SELECT, INSERT, UPDATE, and DELETE to the signed-in user's own `user_id`, using `auth.uid()`. UPDATE has both `USING` and `WITH CHECK`.

The following JSONB columns are available for cloud sync:

| Column | Data |
|---|---|
| `prac` | Paper-practice state |
| `journal` | Practice journal entries |
| `profile` | User profile |
| `watchlist` | Saved market symbols |
| `alerts` | Informational price-alert settings |
| `settings` | App preferences |

The `watchlist`, `alerts`, and `settings` columns were added without dropping or rewriting existing user data.

## Browser setup

Load the pinned SDK first, then the K-CYPHER helper:

```html
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1"></script>
<script src="./backend/supabase-client.js"></script>
```

The helper exposes `window.KCypherCloud` with:

- `signUp(email, password, metadata?)`
- `signIn(email, password)`
- `signOut()`
- `currentUser()`
- `loadCloudData()`
- `saveCloudData(partialData)`
- `onAuthStateChange(callback)`
- `syncWatchlistAndAlertsFromDevice()`
- `restoreWatchlistAndAlertsToDevice()`

The device-to-cloud and cloud-to-device sync functions are explicit calls; the helper does not overwrite local data automatically. The app's sign-in UI and user-facing sync controls still need to be connected to these methods.

## Auth configuration

In Supabase Dashboard, check Authentication settings before enabling sign-up:
1. Add the deployed website URL to the allowed Site URL / redirect URLs.
2. Decide whether email confirmation should remain enabled.
3. Test sign-up, email confirmation, sign-in, sign-out, and session restoration.

Do not disable email confirmation just to make a test pass.

## Android

The current Android project is a WebView wrapper, so it can use the same website backend after the website includes the client helper and auth UI. Do not place secret keys in the Android APK. Native Android auth can be added later if the app moves beyond the WebView wrapper.

## Scope and safety

- This backend stores user accounts and user-owned app data.
- Watchlists and alerts are informational market-tracking features.
- Practice and journal data are for simulation/education.
- It does not connect to exchanges, place orders, execute trades, or store exchange API keys.
- Market analysis and simulated results are not guarantees of future performance.

## Verification completed

- Supabase project status: `ACTIVE_HEALTHY`.
- `public.user_data` has RLS enabled and owner-only policies.
- Supabase security, performance, and health issue checks returned no warning findings at the time of setup.
- The schema update was applied and the new columns were confirmed in the database.