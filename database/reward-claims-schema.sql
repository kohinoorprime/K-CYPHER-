-- K-CYPHER Reward Claims Ledger — review-only schema draft.
-- This file is NOT applied to Supabase by this PR.
-- Before production use, create the timestamped file with `supabase migration new reward_claims_ledger`
-- in the repository's Supabase CLI project, then move/review this SQL into that generated migration.
--
-- Trust model:
--   * Google AdMob SSV callback verification happens in a server-only Edge Function.
--   * Only that trusted server path (service_role) may insert reward grants or mark a
--     one-signal grant consumed. Never accept client-side reward callbacks as proof.
--   * Authenticated clients may SELECT only their own grants; they cannot INSERT,
--     UPDATE, DELETE, or TRUNCATE this table.
--   * transaction_id prevents replay of a Google callback; claim_nonce binds the
--     callback to a server-created, one-time ad attempt.
--
-- No existing tables, rows, RLS policies, auth settings, or storage objects are changed.

begin;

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
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint reward_claims_expiry_shape_check check (
    (reward_type = 'signal_once' and expires_at is null)
    or
    (reward_type <> 'signal_once' and expires_at is not null and expires_at > granted_at)
  ),
  constraint reward_claims_consumption_shape_check check (
    consumed_at is null or reward_type = 'signal_once'
  )
);

create index reward_claims_user_granted_idx
  on public.reward_claims (user_id, granted_at desc);

alter table public.reward_claims enable row level security;

-- No browser role may create or alter reward grants.
revoke all privileges on table public.reward_claims from public, anon, authenticated;
grant select on table public.reward_claims to authenticated;
grant all privileges on table public.reward_claims to service_role;

create policy "Members can read their own reward claims"
  on public.reward_claims
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.reward_claims is
  'Server-verified AdMob reward grants. Client roles are read-only and restricted by user_id RLS.';
comment on column public.reward_claims.claim_nonce is
  'One-time server-generated ad attempt nonce bound into AdMob SSV custom_data.';
comment on column public.reward_claims.transaction_id is
  'Unique AdMob SSV transaction ID; unique constraint prevents callback replay.';
comment on column public.reward_claims.consumed_at is
  'Set only by trusted server logic when a signal_once entitlement is consumed.';

commit;

-- Post-migration verification (read-only):
-- select
--   c.relrowsecurity as rls_enabled,
--   has_table_privilege('anon', 'public.reward_claims', 'SELECT') as anon_select,
--   has_table_privilege('authenticated', 'public.reward_claims', 'SELECT') as authenticated_select,
--   has_table_privilege('authenticated', 'public.reward_claims', 'INSERT') as authenticated_insert,
--   has_table_privilege('authenticated', 'public.reward_claims', 'UPDATE') as authenticated_update,
--   has_table_privilege('authenticated', 'public.reward_claims', 'DELETE') as authenticated_delete,
--   has_table_privilege('authenticated', 'public.reward_claims', 'TRUNCATE') as authenticated_truncate,
--   has_table_privilege('service_role', 'public.reward_claims', 'INSERT') as service_role_insert
-- from pg_class c
-- where c.oid = 'public.reward_claims'::regclass;
