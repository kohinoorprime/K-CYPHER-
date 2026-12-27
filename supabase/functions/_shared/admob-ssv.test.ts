import {
  derEcdsaToP1363,
  parseAdMobCallbackUrl,
} from "./admob-ssv.ts";

Deno.test("preserves signed query order and decodes nonce", () => {
  const nonce = "123e4567-e89b-42d3-a456-426614174000";
  const userId = "123e4567-e89b-42d3-a456-426614174001";
  const signed =
    "ad_network=123&ad_unit=12345678&custom_data=" +
    encodeURIComponent(nonce) +
    "&reward_amount=1&reward_item=kcypher_unlock&timestamp=1760000000000&transaction_id=abcdef0123456789&user_id=" +
    userId;
  const url = "https://example.test/admob-ssv?" + signed +
    "&signature=MEUCIQD5Y2Rlcg&key_id=12345";

  const parsed = parseAdMobCallbackUrl(url);
  if (new TextDecoder().decode(parsed.signedPayload) !== signed) {
    throw new Error("Signed bytes were reordered or rewritten");
  }
  if (parsed.customData !== nonce || parsed.userId !== userId) {
    throw new Error("Signed callback metadata was not decoded correctly");
  }
  if (parsed.rewardAmount !== 1 || parsed.rewardItem !== "kcypher_unlock") {
    throw new Error("Reward metadata did not parse");
  }
});

Deno.test("rejects duplicated signed parameters", () => {
  const nonce = "123e4567-e89b-42d3-a456-426614174000";
  const userId = "123e4567-e89b-42d3-a456-426614174001";
  const signed =
    "ad_network=123&ad_unit=12345678&custom_data=" + nonce +
    "&reward_amount=1&reward_amount=2&reward_item=kcypher_unlock&timestamp=1760000000000&transaction_id=abcdef0123456789&user_id=" +
    userId;
  let rejected = false;
  try {
    parseAdMobCallbackUrl("https://example.test/?" + signed + "&signature=MEU&key_id=123");
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Duplicate reward_amount was accepted");
});

Deno.test("converts DER ECDSA signature integers to 32-byte P1363 values", () => {
  // SEQUENCE { INTEGER 1, INTEGER 2 }
  const der = new Uint8Array([0x30, 0x06, 0x02, 0x01, 0x01, 0x02, 0x01, 0x02]);
  const raw = derEcdsaToP1363(der);
  if (raw.length !== 64 || raw[31] !== 1 || raw[63] !== 2) {
    throw new Error("DER signature conversion returned an invalid result");
  }
});

Deno.test("rejects malformed DER signature", () => {
  let rejected = false;
  try {
    derEcdsaToP1363(new Uint8Array([0x30, 0x01, 0x00]));
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Malformed DER signature was accepted");
});
