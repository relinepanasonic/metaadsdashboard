-- ============================================================================
-- 0044 — Priority keyword groups (SEO #1 → Keywords → Priorities)
-- ----------------------------------------------------------------------------
-- A website has several groups. Each group = one page/topic to win:
--   Priority 1  the keyword we want to rank #1 for (one per group)
--   Priority 2 / 3  supporting keywords that push the same page
-- saved_keywords.group_id + tier place a keyword in a group. focus stays true for
-- every keyword in a group, so the Rank Tracker follows all of them.
-- Run in Supabase (ProfMetaAds) → SQL Editor → paste → Run. (0041 must be run first.)
-- ============================================================================
create table if not exists public.keyword_groups (
  id         uuid primary key default gen_random_uuid(),
  site_id    uuid not null references public.search_console_sites(id) on delete cascade,
  name       text not null,
  target_url text,
  created_at timestamptz not null default now()
);
create index if not exists keyword_groups_site_idx on public.keyword_groups (site_id);

alter table public.saved_keywords
  add column if not exists group_id uuid references public.keyword_groups(id) on delete set null,
  add column if not exists tier     smallint check (tier in (1, 2, 3));

create index if not exists saved_keywords_group_idx on public.saved_keywords (group_id) where group_id is not null;

alter table public.keyword_groups enable row level security;
drop policy if exists keyword_groups_all on public.keyword_groups;
create policy keyword_groups_all on public.keyword_groups for all using (true) with check (true);
