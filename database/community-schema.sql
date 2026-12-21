-- K-CYPHER Community schema
-- Applied to Supabase project ojiuppelwaaqtrdhryly on 2026-12-21.
-- Run only once on a fresh database; this is a reference copy of the live SQL.

create table public.community_rooms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);
create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.community_rooms(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body varchar(2000) not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create table public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body varchar(1000) not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index community_posts_room_created_idx on public.community_posts(room_id, created_at desc);
create index community_posts_author_idx on public.community_posts(author_id);
create index community_comments_post_created_idx on public.community_comments(post_id, created_at asc);
create index community_comments_author_idx on public.community_comments(author_id);
alter table public.community_rooms enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
create policy "Signed-in members can view community rooms" on public.community_rooms for select to authenticated using (true);
create policy "Signed-in members can read community posts" on public.community_posts for select to authenticated using (true);
create policy "Members can create their own community posts" on public.community_posts for insert to authenticated with check ((select auth.uid()) = author_id);
create policy "Members can edit their own community posts" on public.community_posts for update to authenticated using ((select auth.uid()) = author_id) with check ((select auth.uid()) = author_id);
create policy "Members can delete their own community posts" on public.community_posts for delete to authenticated using ((select auth.uid()) = author_id);
create policy "Signed-in members can read community comments" on public.community_comments for select to authenticated using (true);
create policy "Members can create their own community comments" on public.community_comments for insert to authenticated with check ((select auth.uid()) = author_id);
create policy "Members can edit their own community comments" on public.community_comments for update to authenticated using ((select auth.uid()) = author_id) with check ((select auth.uid()) = author_id);
create policy "Members can delete their own community comments" on public.community_comments for delete to authenticated using ((select auth.uid()) = author_id);
revoke all on public.community_rooms, public.community_posts, public.community_comments from anon;
revoke all on public.community_rooms from authenticated;
grant select on public.community_rooms to authenticated;
grant select, insert, update, delete on public.community_posts to authenticated;
grant select, insert, update, delete on public.community_comments to authenticated;
revoke truncate, references, trigger on public.community_posts, public.community_comments from authenticated;
insert into public.community_rooms (slug,name,description) values
('market-talk','Market Talk','General crypto market education and news discussion.'),
('bitcoin','Bitcoin','Bitcoin updates, fundamentals and community discussion.'),
('ethereum','Ethereum','Ethereum ecosystem, upgrades and learning.'),
('altcoins','Altcoins','Learn and discuss other crypto projects responsibly.')
on conflict (slug) do update set name=excluded.name,description=excluded.description;
do $$
begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='community_posts') then alter publication supabase_realtime add table public.community_posts; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='community_comments') then alter publication supabase_realtime add table public.community_comments; end if;
end $$;
