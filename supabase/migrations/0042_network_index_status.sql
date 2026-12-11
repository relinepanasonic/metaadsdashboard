-- ============================================================================
-- 0042 — Backlink Network: Google indexing status (SEO #1 → Backlink Network → Indexing)
-- ----------------------------------------------------------------------------
-- network_gsc_sites     one row per network site: can our Search Console service account
--                       see its property, and what Google says about its sitemap
-- network_index_status  one row per page: what Google's URL Inspection says (cached, so the
--                       tab opens instantly and we stay inside the daily inspection quota)
-- Run in Supabase (ProfMetaAds) → SQL Editor → paste → Run.
-- ============================================================================
create table if not exists public.network_gsc_sites (
  site_id            uuid primary key references public.network_sites(id) on delete cascade,
  property           text,                       -- 'sc-domain:example.com' or 'https://example.com/'
  has_access         boolean not null default false,
  error              text,
  sitemap_submitted  boolean not null default false,
  sitemap_last_read  timestamptz,
  sitemap_urls       integer,
  sitemap_errors     integer,
  checked_at         timestamptz not null default now()
);

create table if not exists public.network_index_status (
  site_id          uuid not null references public.network_sites(id) on delete cascade,
  url              text not null,
  kind             text not null default 'article',   -- 'home' | 'article'
  state            text not null default 'unchecked', -- indexed | crawled | discovered | unknown | other | error
  coverage_state   text,                              -- Google's own wording
  verdict          text,
  last_crawl_at    timestamptz,
  google_canonical text,
  error            text,
  checked_at       timestamptz not null default now(),
  primary key (site_id, url)
);
create index if not exists network_index_status_site_idx on public.network_index_status (site_id);

alter table public.network_gsc_sites enable row level security;
alter table public.network_index_status enable row level security;
drop policy if exists network_gsc_sites_all on public.network_gsc_sites;
create policy network_gsc_sites_all on public.network_gsc_sites for all using (true) with check (true);
drop policy if exists network_index_status_all on public.network_index_status;
create policy network_index_status_all on public.network_index_status for all using (true) with check (true);
