const DEFAULT_APP_ORIGIN = "https://kohinoorprime.github.io";
const ATTEMPT_TTL_MS = 30 * 60 * 1000;
const ALLOWED_REWARD_TYPES = new Set([
  "signal_once",
  "duration_30m",
  "duration_1h",
  "duration_24h",
]);

function allowedOrigins(): Set<string> {
  const configured = Deno.env.get("K_CYPHER_ALLOWED_ORIGINS") || DEFAULT_APP_ORIGIN;
  return new Set(configured.split(",").map((origin) => origin.trim()).filter(Boolean));
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (origin && allowedOrigins().has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(
  body: Record<string, unknown>,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

function isUuid(value: string): boolean {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const cors = corsHeaders(origin);

  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigins().has(origin)) return json({ error: "Origin not allowed" }, 403);
    return new Response("ok", { headers: cors });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, cors);
  if (origin && !allowedOrigins().has(origin)) return json({ error: "Origin not allowed" }, 403, cors);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign-in required" }, 401, cors);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const rewardedAdUnitId = Deno.env.get("ADMOB_REWARDED_AD_UNIT_ID");
  const ssvAdUnitId = Deno.env.get("ADMOB_SSV_AD_UNIT_ID");
  const expectedRewardItem = Deno.env.get("ADMOB_SSV_REWARD_ITEM");
  const expectedRewardAmount = Number(Deno.env.get("ADMOB_SSV_REWARD_AMOUNT") || "");

  if (
    !supabaseUrl || !publishableKey || !serviceRoleKey ||
    !rewardedAdUnitId || !ssvAdUnitId || !expectedRewardItem ||
    !Number.isSafeInteger(expectedRewardAmount) || expectedRewardAmount <= 0
  ) {
    return json({ error: "Reward service is not configured" }, 503, cors);
  }

  let body: { action?: unknown; rewardType?: unknown; claimNonce?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 2_048) return json({ error: "Request is too large" }, 413, cors);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON" }, 400, cors);
  }

  try {
    const authResponse = await fetch(new URL("/auth/v1/user", supabaseUrl), {
      headers: { apikey: publishableKey, Authorization: authorization },
      signal: AbortSignal.timeout(5_000),
    });
    if (!authResponse.ok) return json({ error: "Session is invalid or expired" }, 401, cors);
    const user = await authResponse.json() as { id?: string };
    if (!user.id || !isUuid(user.id)) return json({ error: "Sign-in required" }, 401, cors);

    const restUrl = new URL("/rest/v1/reward_claim_attempts", supabaseUrl);
    const serviceHeaders = {
      apikey: serviceRoleKey,
      Authorization: "Bearer " + serviceRoleKey,
      "Content-Type": "application/json",
    };

    if (body.action === "cancel") {
      if (typeof body.claimNonce !== "string" || !isUuid(body.claimNonce)) {
        return json({ error: "A valid claim nonce is required" }, 400, cors);
      }
      const cancelUrl = new URL(restUrl);
      cancelUrl.searchParams.set("claim_nonce", "eq." + body.claimNonce);
      cancelUrl.searchParams.set("user_id", "eq." + user.id);
      cancelUrl.searchParams.set("status", "eq.pending");
      const cancel = await fetch(cancelUrl, {
        method: "PATCH",
        headers: { ...serviceHeaders, Prefer: "return=representation" },
        body: JSON.stringify({ status: "cancelled" }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!cancel.ok) return json({ error: "Unable to cancel reward attempt" }, 503, cors);
      const rows = await cancel.json() as Array<{ claim_nonce: string }>;
      if (!Array.isArray(rows) || rows.length !== 1) {
        return json({ error: "Reward attempt is no longer pending" }, 409, cors);
      }
      return json({ cancelled: true }, 200, cors);
    }

    if (body.action !== undefined && body.action !== "create") {
      return json({ error: "Unsupported action" }, 400, cors);
    }
    if (typeof body.rewardType !== "string" || !ALLOWED_REWARD_TYPES.has(body.rewardType)) {
      return json({ error: "Unsupported reward option" }, 400, cors);
    }

    // Expire the user's stale pending attempt before attempting to create another.
    const cleanupUrl = new URL(restUrl);
    cleanupUrl.searchParams.set("user_id", "eq." + user.id);
    cleanupUrl.searchParams.set("status", "eq.pending");
    cleanupUrl.searchParams.set("expires_at", "lt." + new Date().toISOString());
    const cleanup = await fetch(cleanupUrl, {
      method: "PATCH",
      headers: { ...serviceHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ status: "expired" }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!cleanup.ok) return json({ error: "Unable to prepare reward attempt" }, 503, cors);

    const claimNonce = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + ATTEMPT_TTL_MS).toISOString();
    const attempt = {
      claim_nonce: claimNonce,
      user_id: user.id,
      reward_type: body.rewardType,
      ad_unit_id: ssvAdUnitId,
      reward_item: expectedRewardItem,
      reward_amount: expectedRewardAmount,
      status: "pending",
      expires_at: expiresAt,
    };

    const insert = await fetch(restUrl, {
      method: "POST",
      headers: { ...serviceHeaders, Prefer: "return=minimal" },
      body: JSON.stringify(attempt),
      signal: AbortSignal.timeout(5_000),
    });
    if (insert.status === 409) {
      return json({ error: "A reward attempt is already active. Complete it or cancel it before trying again." }, 409, cors);
    }
    if (!insert.ok) return json({ error: "Unable to create reward attempt" }, 503, cors);

    return json({
      claimNonce,
      customData: claimNonce,
      userId: user.id,
      rewardType: body.rewardType,
      rewardedAdUnitId,
      expiresAt,
    }, 200, cors);
  } catch {
    return json({ error: "Reward service is temporarily unavailable" }, 503, cors);
  }
});
