import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const sql = await readFile(new URL("../database/reward-claims-schema.sql", import.meta.url), "utf8");
const compact = sql.replace(/--[^\n]*/g, " ").replace(/\s+/g, " ").toLowerCase();

assert.equal((sql.match(/\$\$/g) || []).length, 4, "Both PL/pgSQL blocks must have paired dollar delimiters");
assert.match(compact, /begin;.*commit;/, "Draft migration must be transaction wrapped");
assert.match(compact, /create table public\.reward_claim_attempts/, "Pending attempts table missing");
assert.match(compact, /create table public\.reward_claims/, "Verified rewards table missing");
assert.match(compact, /alter table public\.reward_claim_attempts enable row level security/, "Attempts RLS must be enabled");
assert.match(compact, /alter table public\.reward_claims enable row level security/, "Reward claims RLS must be enabled");
assert.match(compact, /claim_nonce uuid not null unique/, "One-time claim nonce must be unique");
assert.match(compact, /transaction_id text not null unique/, "Google transaction ID must be unique");
assert.match(compact, /where status = 'pending'/, "One pending attempt per user index missing");
assert.match(compact, /create or replace function public\.record_admob_reward_claim[\s\S]*?p_timestamp_ms bigint/, "SSV redemption RPC must bind the signed timestamp");
assert.match(compact, /callback_time_mismatch/, "SSV timestamp window validation missing");
assert.match(compact, /create or replace function public\.consume_admob_single_signal\(p_user_id uuid, p_signal_context text\)/, "Atomic single-signal consumption RPC missing");
assert.match(compact, /consumed_context text/, "Consumed signal context must survive a WebView reload");
assert.match(compact, /security invoker/, "Reward RPCs must use invoker rights");
assert.match(compact, /grant execute on function public\.record_admob_reward_claim\(uuid, uuid, text, text, text, integer, bigint\) to service_role/, "Only the server role may execute SSV redemption");
assert.match(compact, /grant execute on function public\.consume_admob_single_signal\(uuid, text\) to service_role/, "Only the server role may consume a single signal");
assert.match(compact, /revoke all privileges on table public\.reward_claim_attempts from public, anon, authenticated/, "Browser roles must not access pending attempts");
assert.match(compact, /revoke all privileges on table public\.reward_claims from public, anon, authenticated/, "Browser roles must not write reward claims");
assert.match(compact, /using \(\(select auth\.uid\(\)\) = user_id\)/, "Reward reads must be owner-scoped");
assert.doesNotMatch(compact, /drop table|drop schema|truncate table|delete from public\./, "Draft must not contain destructive data operations");

console.log("Reward schema safety checks passed.");
