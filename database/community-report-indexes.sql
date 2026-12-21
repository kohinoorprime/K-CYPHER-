-- Performance indexes for community report foreign keys.
-- Safe to run repeatedly; these indexes are also applied to the live Supabase project.
create index if not exists community_reports_post_fk_idx
  on public.community_reports (post_id) where post_id is not null;

create index if not exists community_reports_comment_fk_idx
  on public.community_reports (comment_id) where comment_id is not null;
