const DEFAULT_APP_ORIGIN = "https://kohinoorprime.github.io";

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

function json(body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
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
  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    return json({ error: "Reward service is not configured" }, 503, cors);
  }

  let body: { action?: unknown; signalKey?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 1_024) return json({ error: "Request is too large" }, 413, cors);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON" }, 400, cors);
  }

  if (body.action !== "status" && body.action !== "consume_signal") {
    return json({ error: "Unsupported action" }, 400, cors);
  }

  try {
    const authResponse = await fetch(new URL("/auth/v1/user", supabaseUrl), {
      headers: { apikey: publishableKey, Authorization: authorization },
      signal: AbortSignal.timeout(5_000),
    });
    if (!authResponse.ok) return json({ error: "Session is invalid or expired" }, 401, cors);
    const user = await authResponse.json() as { id?: string };
    if (!user.id) return json({ error: "Sign-in required" }, 401, cors);

    const adminHeaders = {
      apikey: serviceRoleKey,
      Authorization: "Bearer " + serviceRoleKey,
      "Content-Type": "application/json",
    };

    if (body.action === "consume_signal") {
      if (
        typeof body.signalKey !== "string" ||
        body.signalKey.length < 5 ||
        body.signalKey.length > 256 ||
        !/^[A-Z0-9|:_-]+$/.test(body.signalKey)
      ) {
        return json({ error: "A valid signal context is required" }, 400, cors);
      }
      const consume = await fetch(
        new URL("/rest/v1/rpc/consume_admob_single_signal", supabaseUrl),
        {
          method: "POST",
          headers: adminHeaders,
          body: JSON.stringify({ p_user_id: user.id, p_signal_context: body.signalKey }),
          signal: AbortSignal.timeout(5_000),
        },
      );
      if (!consume.ok) return json({ error: "Signal entitlement could not be consumed" }, 503, cors);
      const claimId = await consume.json() as string | null;
      return json({
        consumed: typeof claimId === "string",
        claimId: claimId || null,
        signalKey: typeof claimId === "string" ? body.signalKey : null
      }, 200, cors);
    }

    const claimsUrl = new URL("/rest/v1/reward_claims", supabaseUrl);
    claimsUrl.searchParams.set("select", "reward_type,expires_at,consumed_at,consumed_context,granted_at");
    claimsUrl.searchParams.set("user_id", "eq." + user.id);
    const claimsResponse = await fetch(claimsUrl, {
      headers: adminHeaders,
      signal: AbortSignal.timeout(5_000),
    });
    if (!claimsResponse.ok) return json({ error: "Reward status could not be read" }, 503, cors);
    const claims = await claimsResponse.json() as Array<{
      reward_type?: string;
      expires_at?: string | null;
      consumed_at?: string | null;
      consumed_context?: string | null;
      granted_at?: string;
    }>;

    const now = Date.now();
    const activeUntil = claims
      .filter((claim) =>
        ["duration_30m", "duration_1h", "duration_24h"].includes(claim.reward_type || "") &&
        typeof claim.expires_at === "string" &&
        Date.parse(claim.expires_at) > now
      )
      .map((claim) => Date.parse(claim.expires_at!))
      .reduce((latest, value) => Math.max(latest, value), 0);

    const signalCreditsAvailable = claims.filter((claim) =>
      claim.reward_type === "signal_once" && claim.consumed_at == null
    ).length;
    const consumedSignalKeys = claims
      .filter((claim) => claim.reward_type === "signal_once" && claim.consumed_context)
      .map((claim) => claim.consumed_context);

    return json({
      activeUntil: activeUntil ? new Date(activeUntil).toISOString() : null,
      signalCreditsAvailable,
      consumedSignalKeys,
    }, 200, cors);
  } catch {
    return json({ error: "Reward status service is temporarily unavailable" }, 503, cors);
  }
});
