import {
  parseAdMobCallbackUrl,
  verifyAdMobCallback,
} from "../_shared/admob-ssv.ts";

function text(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "GET") return text("Method not allowed", 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("AdMob SSV service configuration is incomplete");
    return text("Service unavailable", 503);
  }

  let callback;
  try {
    callback = parseAdMobCallbackUrl(req.url);
  } catch {
    return text("Invalid callback", 400);
  }

  try {
    const validSignature = await verifyAdMobCallback(callback);
    if (!validSignature) return text("Invalid signature", 400);

    // No user/account lookup or reward write happens before the signature is valid.
    const rpcResponse = await fetch(
      new URL("/rest/v1/rpc/record_admob_reward_claim", supabaseUrl),
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: "Bearer " + serviceRoleKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_claim_nonce: callback.customData,
          p_user_id: callback.userId,
          p_transaction_id: callback.transactionId,
          p_ad_unit_id: callback.adUnitId,
          p_reward_item: callback.rewardItem,
          p_reward_amount: callback.rewardAmount,
          p_timestamp_ms: callback.timestamp,
        }),
        signal: AbortSignal.timeout(5_000),
      },
    );

    if (!rpcResponse.ok) {
      // Return 5xx for transient database/API failures so Google can retry its callback.
      console.error("AdMob SSV ledger RPC failed with status", rpcResponse.status);
      return text("Reward ledger unavailable", 503);
    }

    const outcome = await rpcResponse.json() as string;
    if (outcome === "granted" || outcome === "duplicate") return text("OK", 200);

    // The callback signature was valid but its attempt is terminally invalid
    // (expired, mismatched or already processed). Acknowledge it so Google
    // does not repeatedly retry a permanent business-rule rejection.
    console.warn("AdMob SSV callback ignored by reward ledger:", outcome);
    return text("OK", 200);
  } catch {
    console.error("AdMob SSV verification or ledger request failed");
    return text("Verification service unavailable", 503);
  }
});
