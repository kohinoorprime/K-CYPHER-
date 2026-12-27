type ApiKey = { value: string; opaque: boolean };
type Environment = Record<string, string>;

function defaultNamedKey(env: Environment, variable: string): string | null {
  const raw = env[variable];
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
export function getPublishableApiKey(env: Environment = Deno.env.toObject()): string | null {
  return defaultNamedKey(env, "SUPABASE_PUBLISHABLE_KEYS") ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    null;
}

/** Secret keys are opaque API keys; legacy service_role keys are JWTs. */
export function getServerApiKey(env: Environment = Deno.env.toObject()): ApiKey | null {
  const named = defaultNamedKey(env, "SUPABASE_SECRET_KEYS");
  if (named) return { value: named, opaque: true };

  const singular = env.SUPABASE_SECRET_KEY;
  if (singular) return { value: singular, opaque: singular.startsWith("sb_secret_") };

  const legacy = env.SUPABASE_SERVICE_ROLE_KEY;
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
