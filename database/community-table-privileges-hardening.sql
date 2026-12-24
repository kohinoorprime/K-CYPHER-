-- K-CYPHER Community + Private Chat least-privilege hardening
-- Review and apply deliberately after checking the target Supabase project.
-- This migration changes grants only; it does not delete rows or alter RLS policies.
--
-- RLS does not protect against TRUNCATE. Remove broad default table privileges
-- from browser roles, then grant only operations used by the current UI.

begin;

revoke all privileges on table
  public.chat_messages,
  public.chat_profiles,
  public.community_rooms,
  public.community_posts,
  public.community_comments,
  public.community_reports
from anon, authenticated;

-- Private one-to-one chat: members can read messages where they participate
-- and send messages as themselves (enforced by the existing RLS policies).
grant select, insert on table public.chat_messages to authenticated;

-- Chat directory: signed-in members can see profiles and maintain only their
-- own profile (enforced by the existing RLS policies).
grant select, insert, update on table public.chat_profiles to authenticated;

-- Unified community: signed-in members can read rooms/posts/comments and
-- publish posts/replies. Editing/deleting is intentionally not exposed by the
-- current UI and therefore is not granted here.
grant select on table public.community_rooms to authenticated;
grant select, insert on table public.community_posts to authenticated;
grant select, insert on table public.community_comments to authenticated;

-- Members can submit a report and see their own reports; no client-side
-- update/delete access to moderation records.
grant select, insert on table public.community_reports to authenticated;

commit;

-- Post-apply verification (run separately):
-- select t as table_name,
--   has_table_privilege('anon', t, 'SELECT') as anon_select,
--   has_table_privilege('anon', t, 'TRUNCATE') as anon_truncate,
--   has_table_privilege('authenticated', t, 'TRUNCATE') as member_truncate,
--   has_table_privilege('authenticated', t, 'DELETE') as member_delete,
--   has_table_privilege('authenticated', t, 'UPDATE') as member_update
-- from unnest(array[
--   'public.chat_messages','public.chat_profiles','public.community_rooms',
--   'public.community_posts','public.community_comments','public.community_reports'
-- ]) as t
-- order by t;
