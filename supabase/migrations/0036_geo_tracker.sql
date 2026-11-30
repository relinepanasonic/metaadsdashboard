-- ============================================================================
-- 0036_geo_tracker.sql
-- Real per-workspace GEO / AEO Citation Tracker.
-- Stores tracked AI prompts, mention results, competitors cited, and excerpts
-- scoped to each client workspace (client_id).
-- ============================================================================

create table if not exists public.geo_prompts (
  id              uuid primary key default gen_random_uuid(),
  client_id       text not null,
  prompt          text not null,
  engine          text not null default 'Claude',
  mentioned       boolean,
  competitors     text[] not null default '{}',
  answer_excerpt  text,
  checked_at      timestamptz,
  created_at      timestamptz not null default now()
);

create index if not exists geo_prompts_client_idx on public.geo_prompts (client_id, created_at desc);

alter table public.geo_prompts enable row level security;
