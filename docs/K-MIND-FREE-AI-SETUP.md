# K-MIND Free AI setup (Google Gemini)

This adds an **opt-in** Google Gemini Free Tier route to the existing authenticated `kmind-ai` Supabase Edge Function. The current configured provider remains available when the user does not select Free AI.

## What this does

- Keeps K-MIND Learning, approved lessons, photo learning, and chat in place.
- Routes only requests that explicitly select `provider: "gemini-free"` and include `freeTierConsent: true` to Gemini.
- Does not fall back to a paid provider when Gemini free quota is exhausted.
- Keeps the Gemini API key in Supabase Edge Function secrets; it is never sent to the browser.
- Supports text and PNG/JPEG/WEBP image input through Gemini `generateContent`.
- Keeps authentication and the educational-only guardrails in the Edge Function.

## Free-tier notice

Google's Gemini API Free Tier is limited to eligible models and project-specific quotas. The active RPM/TPM/RPD limits can change and must be checked in AI Studio. Free-tier prompts and responses may be used by Google to improve its products. Do not send personal, sensitive, confidential, account, or authentication information through the Free AI option.

Official references:
- Pricing: https://ai.google.dev/gemini-api/docs/pricing
- Rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
- API key setup: https://ai.google.dev/gemini-api/docs/get-started

## Admin setup (adult project/account owner)

1. Create or select a Google AI Studio project that is eligible for the Gemini API Free Tier.
2. Create a Gemini API key in AI Studio. Do not enable billing or link a billing account if the requirement is strictly no-cost usage.
3. In Supabase Dashboard, open Project Settings / Edge Function Secrets (or the Edge Functions secrets page) for this project.
4. Add:
   - `GEMINI_API_KEY` = the key created in AI Studio
   - `GEMINI_FREE_MODEL` = `gemini-3.8-flash` (optional; this is the default in code)
5. Deploy the updated `kmind-ai` function from `supabase/functions/kmind-ai/index.ts`.
6. Check the project's active model limits in AI Studio before use. If free access is unavailable or quota is exhausted, the Free AI request returns a clear message and does not switch to a paid provider.

Never commit the key to GitHub, HTML, JavaScript, or chat messages. Only store it as a Supabase Edge Function secret.

## User experience

The K-MIND Chat and Learning pages show a Free AI checkbox. It is off by default. Selecting it sends the current question and selected approved lesson context (and, for photo explanation, the chosen image) to Google only after the user accepts the notice. Unchecked requests continue through the existing configured provider.

The Free AI route is optional. If its key has not been configured, the rest of K-MIND continues to work with the existing provider and the approved-library keyword fallback.
