-- K-CYPHER Reward Claims Ledger — review-only schema draft.
-- NOT applied to Supabase by this PR.
-- Generate a timestamped migration using: supabase migration new reward_claims_ledger
-- Then review/move this SQL into that generated migration before applying.
--
-- Trust model:
--   * Authenticated Edge Function creates a short-lived pending attempt and nonce.
--   * Android sets that server-issued nonce as AdMob SSV custom_data.
--   * Only the SSV Edge Function, after ECDSA verification, calls the atomic
--     record_admob_reward_claim RPC with the server role.
--   * Browser clients cannot write attempts or grants. Users can only SELECT
--     their own verified reward grants.
--   * Unique transaction_id and claim_nonce constraints prevent callback replay.
--
-- No existing tables, rows, policies, auth settings, or Storage objects are changed.

begin;

create table public.reward_claim_attempts (
  claim_nonce uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_type text not null
    check (reward_type in ('signal_once', 'duration_30m', 'duration_1h', 'duration_24h')),
  ad_unit_id text not null
    check (char_length(ad_unit_id) between 1 and 128),
  reward_item text not null
    check (char_length(reward_item) between 1 and 64),
  reward_amount integer not null
    check (reward_amount > 0),
  status text not null default 'pending'
    check (status in ('pending', 'fulfilled', 'expired', 'cancelled')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  fulfilled_at timestamptz,
  transaction_id text unique,
  constraint reward_claim_attempt_expiry_check check (expires_at > created_at),
  constraint reward_claim_attempt_fulfilment_check check (
    (status = 'fulfilled' and fulfilled_at is not null and transaction_id is not null)
    or
    (status <> 'fulfilled' and fulfilled_at is null and transaction_id is null)
  )
);

-- One active attempt per account avoids overlapping/replayed ad intents.
create unique index reward_claim_attempts_one_pending_per_user
  on public.reward_claim_attempts (user_id)
  where status = 'pending';

create index reward_claim_attempts_expiry_idx
  on public.reward_claim_attempts (expires_at)
  where status = 'pending';

create table public.reward_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  claim_nonce uuid not null unique,
  transaction_id text not null unique
    check (char_length(transaction_id) between 1 and 128),
  reward_type text not null
    check (reward_type in ('signal_once', 'duration_30m', 'duration_1h', 'duration_24h')),
  ad_unit_id text not null
    check (char_length(ad_unit_id) between 1 and 128),
  reward_item text not null
    check (char_length(reward_item) between 1 and 64),
  reward_amount integer not null
    check (reward_amount > 0),
  granted_at timestamptz not null,
  expires_at timestamptz,
  consumed_at timestamptz,
  consumed_context text,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint reward_claims_expiry_shape_check check (
    (reward_type = 'signal_once' and expires_at is null)
    or
    (reward_type <> 'signal_once' and expires_at is not null and expires_at > granted_at)
  ),
  constraint reward_claims_consumption_shape_check check (
    (reward_type <> 'signal_once' and consumed_at is null and consumed_context is null)
    or
    (reward_type = 'signal_once' and (
      (consumed_at is null and consumed_context is null)
      or (consumed_at is not null and consumed_context is not null)
    ))
  )
);

create index reward_claims_user_granted_idx
  on public.reward_claims (user_id, granted_at desc);

-- A one-signal entitlement may unlock one unique candle context per user only once.
create unique index reward_claims_one_credit_per_signal
  on public.reward_claims (user_id, consumed_context)
  where consumed_context is not null;

alter table public.reward_claim_attempts enable row level security;
alter table public.reward_claims enable row level security;

-- Pending attempts are server-private. No browser role can read or mutate them.
revoke all privileges on table public.reward_claim_attempts from public, anon, authenticated;
grant all privileges on table public.reward_claim_attempts to service_role;

-- Browser clients can inspect only their own verified grants; they cannot mint,
-- alter, delete, or truncate reward entitlements.
revoke all privileges on table public.reward_claims from public, anon, authenticated;
grant select on table public.reward_claims to authenticated;
grant all privileges on table public.reward_claims to service_role;

create policy "Members can read their own reward claims"
  on public.reward_claims
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Atomic and idempotent redemption. The Edge Function must call this only AFTER
-- Google signature verification. SECURITY INVOKER means the service_role caller
-- uses its own granted privileges; no SECURITY DEFINER/RLS bypass is introduced.
create or replace function public.record_admob_reward_claim(
  p_claim_nonce uuid,
  p_user_id uuid,
  p_transaction_id text,
  p_ad_unit_id text,
  p_reward_item text,
  p_reward_amount integer,
  p_timestamp_ms bigint
)
returns text
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_attempt public.reward_claim_attempts%rowtype;
  v_existing public.reward_claims%rowtype;
  v_claim_id uuid;
  v_now timestamptz := statement_timestamp();
  v_expires_at timestamptz;
begin
  select *
    into v_attempt
    from public.reward_claim_attempts
   where claim_nonce = p_claim_nonce
   for update;

  if not found then
    return 'attempt_not_found';
  end if;

  select *
    into v_existing
    from public.reward_claims
   where transaction_id = p_transaction_id;

  if found then
    if v_existing.claim_nonce = p_claim_nonce then
      return 'duplicate';
    end if;
    return 'transaction_conflict';
  end if;

  if v_attempt.status <> 'pending' then
    if v_attempt.status = 'fulfilled' and v_attempt.transaction_id = p_transaction_id then
      return 'duplicate';
    end if;
    return 'attempt_already_processed';
  end if;

  if v_attempt.expires_at <= v_now then
    update public.reward_claim_attempts
       set status = 'expired'
     where claim_nonce = p_claim_nonce;
    return 'attempt_expired';
  end if;

  if p_timestamp_ms < floor(extract(epoch from v_attempt.created_at) * 1000)::bigint
     or p_timestamp_ms > floor(extract(epoch from v_attempt.expires_at) * 1000)::bigint
     or p_timestamp_ms > floor(extract(epoch from (v_now + interval '5 minutes')) * 1000)::bigint then
    return 'callback_time_mismatch';
  end if;

  if v_attempt.user_id <> p_user_id
     or v_attempt.ad_unit_id <> p_ad_unit_id
     or v_attempt.reward_item <> p_reward_item
     or v_attempt.reward_amount <> p_reward_amount then
    return 'callback_mismatch';
  end if;

  if v_attempt.reward_type = 'signal_once' then
    v_expires_at := null;
  else
    -- Duration unlocks stack from the latest still-active expiry instead of
    -- shortening an existing entitlement when a user watches another ad.
    select greatest(v_now, coalesce(max(expires_at), v_now))
      into v_expires_at
      from public.reward_claims
     where user_id = v_attempt.user_id
       and reward_type <> 'signal_once'
       and expires_at > v_now;

    v_expires_at := v_expires_at + case v_attempt.reward_type
      when 'duration_30m' then interval '30 minutes'
      when 'duration_1h' then interval '1 hour'
      when 'duration_24h' then interval '24 hours'
    end;
  end if;

  insert into public.reward_claims (
    user_id, claim_nonce, transaction_id, reward_type,
    ad_unit_id, reward_item, reward_amount, granted_at, expires_at
  ) values (
    v_attempt.user_id, v_attempt.claim_nonce, p_transaction_id, v_attempt.reward_type,
    v_attempt.ad_unit_id, v_attempt.reward_item, v_attempt.reward_amount, v_now, v_expires_at
  )
  on conflict do nothing
  returning id into v_claim_id;

  if v_claim_id is null then
    select *
      into v_existing
      from public.reward_claims
     where transaction_id = p_transaction_id
        or claim_nonce = p_claim_nonce
     limit 1;

    if found and v_existing.claim_nonce = p_claim_nonce
       and v_existing.transaction_id = p_transaction_id then
      update public.reward_claim_attempts
         set status = 'fulfilled',
             fulfilled_at = coalesce(fulfilled_at, v_now),
             transaction_id = p_transaction_id
       where claim_nonce = p_claim_nonce;
      return 'duplicate';
    end if;
    return 'claim_conflict';
  end if;

  update public.reward_claim_attempts
     set status = 'fulfilled',
         fulfilled_at = v_now,
         transaction_id = p_transaction_id
   where claim_nonce = p_claim_nonce;

  return 'granted';
end;
$$;

revoke all on function public.record_admob_reward_claim(uuid, uuid, text, text, text, integer, bigint)
  from public, anon, authenticated;
grant execute on function public.record_admob_reward_claim(uuid, uuid, text, text, text, integer, bigint)
  to service_role;


-- Atomically consume the oldest verified single-signal entitlement. Only the
-- authenticated server endpoint may call this RPC using service_role.
create or replace function public.consume_admob_single_signal(p_user_id uuid, p_signal_context text)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_claim_id uuid;
begin
  if p_signal_context is null
     or char_length(p_signal_context) < 5
     or char_length(p_signal_context) > 256 then
    return null;
  end if;

  -- Serialize duplicate clicks for the same account + signal context.
  perform pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || ':' || p_signal_context, 0)
  );

  select id
    into v_claim_id
    from public.reward_claims
   where user_id = p_user_id
     and consumed_context = p_signal_context
   limit 1;

  if found then
    return v_claim_id;
  end if;

  update public.reward_claims as claim
     set consumed_at = statement_timestamp(),
         consumed_context = p_signal_context
   where claim.id = (
     select candidate.id
       from public.reward_claims as candidate
      where candidate.user_id = p_user_id
        and candidate.reward_type = 'signal_once'
        and candidate.consumed_at is null
      order by candidate.granted_at asc, candidate.created_at asc
      for update skip locked
      limit 1
   )
   returning claim.id into v_claim_id;

  return v_claim_id;
end;
$$;

revoke all on function public.consume_admob_single_signal(uuid, text)
  from public, anon, authenticated;
grant execute on function public.consume_admob_single_signal(uuid, text)
  to service_role;

comment on table public.reward_claim_attempts is
  'Server-created, short-lived AdMob reward attempts. Never exposed to browser roles.';
comment on table public.reward_claims is
  'Server-verified AdMob reward grants. Authenticated clients can read only their own grants.';
comment on column public.reward_claims.claim_nonce is
  'Unique server-issued nonce attached to AdMob SSV custom_data.';
comment on column public.reward_claims.transaction_id is
  'Unique AdMob SSV transaction ID; unique constraint prevents callback replay.';
comment on column public.reward_claims.consumed_at is
  'Set only by trusted server logic when a signal_once entitlement is consumed.';
comment on column public.reward_claims.consumed_context is
  'Exact symbol/timeframe/signal/candle key unlocked by this one-signal entitlement; persisted so a reload does not lose access.';

commit;

-- Read-only verification after a future, separately approved migration:
-- select
--   c.relname as table_name,
--   c.relrowsecurity as rls_enabled,
--   has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
--   has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_select,
--   has_table_privilege('authenticated', c.oid, 'INSERT') as authenticated_insert,
--   has_table_privilege('authenticated', c.oid, 'UPDATE') as authenticated_update,
--   has_table_privilege('authenticated', c.oid, 'DELETE') as authenticated_delete,
--   has_table_privilege('authenticated', c.oid, 'TRUNCATE') as authenticated_truncate,
--   has_table_privilege('service_role', c.oid, 'INSERT') as service_role_insert
-- from pg_class c
-- where c.oid in (
--   'public.reward_claim_attempts'::regclass,
--   'public.reward_claims'::regclass
-- )
-- order by c.relname;
