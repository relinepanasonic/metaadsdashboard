-- ============================================================================
-- 0054_campaign_brief.sql — Campaign Brief: where a brief's campaign goes in Meta, and what was created.
-- Run in Supabase (Digitalads / ProfMetaAds) -> SQL Editor -> Paste -> Run. Safe to run twice.
-- ============================================================================
begin;

alter table public.product_briefs add column if not exists setup jsonb not null default '{}';       -- locations, dates, ad account, Page
alter table public.product_briefs add column if not exists created jsonb not null default '{}';     -- ids of the campaign, ad set and ads
alter table public.product_briefs add column if not exists creating_at timestamptz;                 -- stops two people creating it at once

commit;
