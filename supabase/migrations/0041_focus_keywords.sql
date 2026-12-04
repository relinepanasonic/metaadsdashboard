-- ============================================================================
-- 0041 — Focus keywords (SEO #1 → Keywords → star; Rank Tracker tab)
-- ----------------------------------------------------------------------------
-- A saved keyword can be marked as a focus keyword. The Rank Tracker tab reads
-- live Search Console positions for every focus keyword of the selected site.
-- target_url: the page that SHOULD rank for it (optional), so the tracker can
-- warn when Google ranks a different page.
-- Run in Supabase (ProfMetaAds) → SQL Editor → paste → Run.
-- ============================================================================
alter table public.saved_keywords
  add column if not exists focus      boolean not null default false,
  add column if not exists target_url text,
  add column if not exists focused_at timestamptz;

create index if not exists saved_keywords_focus_idx on public.saved_keywords (site_id) where focus;
