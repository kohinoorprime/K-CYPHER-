type ApiKey = { value: string; opaque: boolean };

function defaultNamedKey(variable: string): string | null {
  const raw = Deno.env.get(variable);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const value = parsed.default;
    return typeof value === "string" && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Supports current named Supabase keys and legacy JWT-based project keys. */
export function getPublishableApiKey(): string | null {
  return defaultNamedKey("SUPABASE_PUBLISHABLE_KEYS") ||
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ||
    Deno.env.get("SUPABASE_ANON_KEY") ||
    null;
}

/** Secret keys are opaque API keys; legacy service_role keys are JWTs. */
export function getServerApiKey(): ApiKey | null {
  const named = defaultNamedKey("SUPABASE_SECRET_KEYS");
  if (named) return { value: named, opaque: true };

  const singular = Deno.env.get("SUPABASE_SECRET_KEY");
  if (singular) return { value: singular, opaque: singular.startsWith("sb_secret_") };

  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return { value: legacy, opaque: false };

  return null;
}

/** New secret keys belong only in apikey; legacy service_role JWTs use both headers. */
export function getServerApiHeaders(
  key: ApiKey,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    apikey: key.value,
    ...(key.opaque ? {} : { Authorization: "Bearer " + key.value }),
    ...extra,
  };
}
