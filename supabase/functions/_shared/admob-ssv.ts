const ADMOB_VERIFIER_KEYS_URL = "https://www.gstatic.com/admob/reward/verifier-keys.json";
const KEY_CACHE_TTL_MS = 23 * 60 * 60 * 1000;
const KEY_FETCH_TIMEOUT_MS = 5_000;

type AdMobVerifierKey = {
  keyId: number;
  base64: string;
};

type CachedVerifierKeys = {
  expiresAt: number;
  keys: Map<number, CryptoKey>;
};

export type ParsedAdMobCallback = {
  signedPayload: Uint8Array;
  signature: Uint8Array;
  keyId: number;
  params: URLSearchParams;
  customData: string;
  userId: string;
  adUnitId: string;
  rewardItem: string;
  rewardAmount: number;
  transactionId: string;
  timestamp: number;
};

let verifierKeyCache: CachedVerifierKeys | null = null;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function decodeBase64Url(value: string): Uint8Array {
  if (!value || !/^[A-Za-z0-9_+\/-]+={0,2}$/.test(value)) {
    throw new Error("Invalid base64 value");
  }
  const standard = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = standard.padEnd(Math.ceil(standard.length / 4) * 4, "=");
  const decoded = atob(padded);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function readDerLength(bytes: Uint8Array, offset: number): { length: number; next: number } {
  if (offset >= bytes.length) throw new Error("Malformed DER length");
  const first = bytes[offset];
  if (first < 0x80) return { length: first, next: offset + 1 };
  const count = first & 0x7f;
  if (count < 1 || count > 2 || offset + count >= bytes.length) {
    throw new Error("Unsupported DER length");
  }
  let length = 0;
  for (let index = 0; index < count; index++) {
    length = (length << 8) | bytes[offset + 1 + index];
  }
  return { length, next: offset + 1 + count };
}

function readDerInteger(bytes: Uint8Array, offset: number, width: number): { value: Uint8Array; next: number } {
  if (bytes[offset] !== 0x02) throw new Error("Malformed DER integer");
  const parsedLength = readDerLength(bytes, offset + 1);
  const start = parsedLength.next;
  const end = start + parsedLength.length;
  if (end > bytes.length || parsedLength.length < 1) throw new Error("Malformed DER integer length");

  let integer = bytes.slice(start, end);
  while (integer.length > 1 && integer[0] === 0) integer = integer.slice(1);
  if (integer.length > width) throw new Error("ECDSA integer exceeds curve width");

  const normalized = new Uint8Array(width);
  normalized.set(integer, width - integer.length);
  return { value: normalized, next: end };
}

/** Convert AdMob's DER-encoded ECDSA P-256 signature to WebCrypto's 64-byte P1363 form. */
export function derEcdsaToP1363(signature: Uint8Array, width = 32): Uint8Array {
  if (signature.length === width * 2) return signature.slice();
  if (signature.length < 8 || signature[0] !== 0x30) throw new Error("Malformed ECDSA signature");

  const sequenceLength = readDerLength(signature, 1);
  if (sequenceLength.length !== signature.length - sequenceLength.next) {
    throw new Error("Malformed ECDSA sequence");
  }

  const r = readDerInteger(signature, sequenceLength.next, width);
  const s = readDerInteger(signature, r.next, width);
  if (s.next !== signature.length) throw new Error("Trailing ECDSA signature bytes");

  const raw = new Uint8Array(width * 2);
  raw.set(r.value, 0);
  raw.set(s.value, width);
  return raw;
}

/** Preserve the exact signed query bytes. Do not reserialize URLSearchParams before verifying. */
export function parseAdMobCallbackUrl(rawUrl: string): ParsedAdMobCallback {
  const queryStart = rawUrl.indexOf("?");
  if (queryStart < 0) throw new Error("Missing callback query");
  const rawQuery = rawUrl.slice(queryStart + 1).split("#", 1)[0];
  const signatureMarker = "&signature=";
  const signatureIndex = rawQuery.indexOf(signatureMarker);

  if (signatureIndex <= 0 || rawQuery.indexOf(signatureMarker, signatureIndex + 1) !== -1) {
    throw new Error("Missing or duplicate signature parameter");
  }

  const signedQuery = rawQuery.slice(0, signatureIndex);
  const signatureAndKey = rawQuery.slice(signatureIndex + 1);
  const keyMarker = "&key_id=";
  const keyIndex = signatureAndKey.indexOf(keyMarker);

  if (
    keyIndex < "signature=".length ||
    signatureAndKey.indexOf(keyMarker, keyIndex + 1) !== -1
  ) {
    throw new Error("Missing or duplicate key_id parameter");
  }

  const signatureValue = signatureAndKey.slice("signature=".length, keyIndex);
  const keyIdValue = signatureAndKey.slice(keyIndex + keyMarker.length);
  if (!signatureValue || !/^\d{1,20}$/.test(keyIdValue) || keyIdValue.includes("&")) {
    throw new Error("Malformed signature or key_id");
  }

  const params = new URLSearchParams(signedQuery);
  const required = [
    "ad_unit",
    "custom_data",
    "reward_amount",
    "reward_item",
    "timestamp",
    "transaction_id",
    "user_id",
  ];
  for (const name of required) {
    if (params.getAll(name).length !== 1 || !params.get(name)) {
      throw new Error("Missing or duplicate " + name);
    }
  }

  const keyId = Number(keyIdValue);
  const rewardAmount = Number(params.get("reward_amount"));
  const timestamp = Number(params.get("timestamp"));
  const transactionId = params.get("transaction_id")!;
  const customData = params.get("custom_data")!;
  const userId = params.get("user_id")!;
  const adUnitId = params.get("ad_unit")!;
  const rewardItem = params.get("reward_item")!;

  if (!Number.isSafeInteger(keyId) || keyId <= 0) throw new Error("Invalid key_id");
  if (!Number.isSafeInteger(rewardAmount) || rewardAmount <= 0) throw new Error("Invalid reward_amount");
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) throw new Error("Invalid timestamp");
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(customData)) {
    throw new Error("Invalid server-issued custom_data nonce");
  }
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(userId)) {
    throw new Error("Invalid user_id");
  }
  if (!/^[a-f0-9]{16,128}$/i.test(transactionId)) throw new Error("Invalid transaction_id");
  if (adUnitId.length > 128 || rewardItem.length > 64) throw new Error("Invalid reward metadata");

  return {
    signedPayload: new TextEncoder().encode(signedQuery),
    signature: decodeBase64Url(signatureValue),
    keyId,
    params,
    customData,
    userId,
    adUnitId,
    rewardItem,
    rewardAmount,
    transactionId,
    timestamp,
  };
}

async function fetchVerifierKeys(forceRefresh = false): Promise<CachedVerifierKeys> {
  if (!forceRefresh && verifierKeyCache && Date.now() < verifierKeyCache.expiresAt) {
    return verifierKeyCache;
  }

  const response = await fetch(ADMOB_VERIFIER_KEYS_URL, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(KEY_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error("AdMob verifier key service returned " + response.status);

  const text = await response.text();
  if (text.length > 128_000) throw new Error("AdMob verifier key response is too large");
  const data = JSON.parse(text) as { keys?: AdMobVerifierKey[] };
  if (!Array.isArray(data.keys) || data.keys.length < 1 || data.keys.length > 32) {
    throw new Error("AdMob verifier key response is invalid");
  }

  const keys = new Map<number, CryptoKey>();
  for (const item of data.keys) {
    if (!Number.isSafeInteger(item.keyId) || typeof item.base64 !== "string") continue;
    const spki = decodeBase64Url(item.base64);
    const key = await crypto.subtle.importKey(
      "spki",
      toArrayBuffer(spki),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    keys.set(item.keyId, key);
  }
  if (keys.size === 0) throw new Error("No usable AdMob verifier keys");

  verifierKeyCache = { keys, expiresAt: Date.now() + KEY_CACHE_TTL_MS };
  return verifierKeyCache;
}

export async function verifyP256DerSignature(
  publicKey: CryptoKey,
  signedPayload: Uint8Array,
  derSignature: Uint8Array,
): Promise<boolean> {
  const rawSignature = derEcdsaToP1363(derSignature);
  return await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    toArrayBuffer(rawSignature),
    toArrayBuffer(signedPayload),
  );
}

export async function verifyAdMobCallback(callback: ParsedAdMobCallback): Promise<boolean> {
  let cached = await fetchVerifierKeys();
  let publicKey = cached.keys.get(callback.keyId);
  if (!publicKey) {
    cached = await fetchVerifierKeys(true);
    publicKey = cached.keys.get(callback.keyId);
  }
  if (!publicKey) return false;

  return await verifyP256DerSignature(publicKey, callback.signedPayload, callback.signature);
}
