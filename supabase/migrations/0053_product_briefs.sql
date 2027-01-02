-- ============================================================================
-- 0053_product_briefs.sql — Meta Ads > Product Brief: one brief per product or service,
-- with the AI's ad plan and the campaigns that sell it (Ad Doctor then uses its target).
-- Run in Supabase (Digitalads / ProfMetaAds) -> SQL Editor -> Paste -> Run. Safe to run twice.
-- ============================================================================
begin;

create table if not exists public.product_briefs (
  id                uuid primary key default gen_random_uuid(),
  client_id         text not null,
  client_name       text not null default '',
  name              text not null,
  price_idr         numeric not null default 0,
  margin_pct        numeric not null default 35,
  closing_rate_pct  numeric not null default 10,
  sell_by           text not null default 'whatsapp' check (sell_by in ('whatsapp', 'website')),
  custom_target_idr numeric not null default 0,      -- 0 = worked out from price, margin and closing rate
  daily_budget_idr  numeric not null default 0,
  audience          text not null default '',
  problem           text not null default '',
  offer             text not null default '',
  proof             text not null default '',
  avoid             text not null default '',
  link              text not null default '',
  campaign_ids      text[] not null default '{}',
  plan              jsonb,
  plan_at           timestamptz,
  approved_at       timestamptz,
  approved_by       text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create unique index if not exists product_briefs_client_name_idx on public.product_briefs (client_id, lower(name));

alter table public.product_briefs enable row level security;
revoke all on public.product_briefs from anon, authenticated;
grant all on public.product_briefs to service_role;

commit;
