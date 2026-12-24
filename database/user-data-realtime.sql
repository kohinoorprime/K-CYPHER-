-- K-CYPHER: enable per-account live sync for the existing user_data row.
-- Applied to Supabase project ojiuppelwaaqtrdhryly on 2026-12-24.
-- RLS remains enabled; authenticated users can only SELECT their own row.
-- The frontend subscribes with a user_id filter and applies updates locally.
alter publication supabase_realtime add table public.user_data;
