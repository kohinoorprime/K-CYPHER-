import {
  getPublishableApiKey,
  getServerApiHeaders,
  getServerApiKey,
} from "./supabase-keys.ts";

Deno.test("prefers current named publishable and secret keys", () => {
  const env = {
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: "sb_publishable_demo" }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_demo" }),
    SUPABASE_ANON_KEY: "legacy-anon",
    SUPABASE_SERVICE_ROLE_KEY: "legacy-service",
  };
  if (getPublishableApiKey(env) !== "sb_publishable_demo") {
    throw new Error("Named publishable key was not selected");
  }
  const secret = getServerApiKey(env);
  if (!secret || secret.value !== "sb_secret_demo" || !secret.opaque) {
    throw new Error("Named secret key was not selected as opaque");
  }
  const headers = getServerApiHeaders(secret, { "Content-Type": "application/json" });
  if (headers.apikey !== "sb_secret_demo" || "Authorization" in headers) {
    throw new Error("Opaque secret key must be sent only in apikey");
  }
});

Deno.test("supports legacy JWT-based keys without breaking existing projects", () => {
  const env = {
    SUPABASE_ANON_KEY: "legacy-anon",
    SUPABASE_SERVICE_ROLE_KEY: "legacy-service-jwt",
  };
  if (getPublishableApiKey(env) !== "legacy-anon") {
    throw new Error("Legacy anon key fallback failed");
  }
  const secret = getServerApiKey(env);
  if (!secret || secret.value !== "legacy-service-jwt" || secret.opaque) {
    throw new Error("Legacy service role key fallback failed");
  }
  const headers = getServerApiHeaders(secret);
  if (
    headers.apikey !== "legacy-service-jwt" ||
    headers.Authorization !== "Bearer legacy-service-jwt"
  ) {
    throw new Error("Legacy service role JWT must use both headers");
  }
});

Deno.test("supports singular compatibility variables and rejects malformed named maps safely", () => {
  const env = {
    SUPABASE_PUBLISHABLE_KEYS: "{bad-json",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_singular",
    SUPABASE_SECRET_KEYS: "{bad-json",
    SUPABASE_SECRET_KEY: "sb_secret_singular",
  };
  if (getPublishableApiKey(env) !== "sb_publishable_singular") {
    throw new Error("Singular publishable key fallback failed");
  }
  const secret = getServerApiKey(env);
  if (!secret || secret.value !== "sb_secret_singular" || !secret.opaque) {
    throw new Error("Singular secret key fallback failed");
  }
});
