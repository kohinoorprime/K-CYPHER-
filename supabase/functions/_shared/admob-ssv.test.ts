import {
  derEcdsaToP1363,
  parseAdMobCallbackUrl,
  verifyP256DerSignature,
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


function p1363ToDer(signature: Uint8Array): Uint8Array {
  const encodeInteger = (bytes: Uint8Array): Uint8Array => {
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0) start++;
    let value = bytes.slice(start);
    if (value[0] & 0x80) value = new Uint8Array([0, ...value]);
    return new Uint8Array([0x02, value.length, ...value]);
  };
  const r = encodeInteger(signature.slice(0, 32));
  const s = encodeInteger(signature.slice(32));
  const body = new Uint8Array([...r, ...s]);
  return new Uint8Array([0x30, body.length, ...body]);
}

Deno.test("verifies a valid P-256 ECDSA signature and rejects tampering", async () => {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const payload = new TextEncoder().encode("K-CYPHER SSV unit test");
  const payloadBuffer = new ArrayBuffer(payload.byteLength);
  new Uint8Array(payloadBuffer).set(payload);
  const rawSignature = new Uint8Array(await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    pair.privateKey,
    payloadBuffer,
  ));
  const derSignature = p1363ToDer(rawSignature);

  const valid = await verifyP256DerSignature(pair.publicKey, payload, derSignature);
  if (!valid) throw new Error("A valid ECDSA signature was rejected");

  const tampered = payload.slice();
  tampered[0] ^= 1;
  const invalid = await verifyP256DerSignature(pair.publicKey, tampered, derSignature);
  if (invalid) throw new Error("A tampered ECDSA payload was accepted");
});
