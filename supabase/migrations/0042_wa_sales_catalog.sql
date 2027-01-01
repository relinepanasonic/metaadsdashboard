-- ============================================================================
-- 0042_wa_sales_catalog.sql
-- Per-workspace Product Price Catalog, Estimate Goals, and WhatsApp Sales Log
-- (synced manually OR automatically via webhook from Oli Fefe Chatbot).
--
-- Run in Supabase -> SQL Editor -> Paste -> Run.
-- ============================================================================

-- 1. Product price catalog per workspace (used to price deals & estimate AOV/margin)
create table if not exists public.client_products (
  id              uuid primary key default gen_random_uuid(),
  client_id       text not null,
  name            text not null,
  sku             text,
  price_idr       numeric not null default 0,
  margin_pct      numeric not null default 35,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);

create index if not exists client_products_client_idx on public.client_products (client_id, created_at desc);

-- 2. Estimate goals & chatbot webhook secret per workspace
create table if not exists public.client_sales_goals (
  client_id            text primary key,
  client_name          text not null default '',
  monthly_revenue_idr  numeric not null default 50000000,
  est_closing_rate_pct numeric not null default 12,
  est_aov_idr          numeric not null default 0,         -- 0 = auto average from product catalog
  est_margin_pct       numeric not null default 35,
  webhook_secret       text not null default encode(gen_random_bytes(20), 'hex'),
  updated_at           timestamptz not null default now()
);

-- 3. WhatsApp closed sales & qualified deals (manual entry OR Oli Fefe Chatbot webhook)
create table if not exists public.wa_sales_deals (
  id              uuid primary key default gen_random_uuid(),
  client_id       text not null,
  client_name     text not null default '',
  external_ref    text,                                    -- chatbot order/session id (prevents duplicates)
  source          text not null default 'manual' check (source in ('manual', 'chatbot')),
  customer_name   text,
  customer_phone  text,
  product_id      uuid references public.client_products(id) on delete set null,
  product_name    text not null default '',
  quantity        int not null default 1,
  amount_idr      numeric not null default 0,
  status          text not null default 'closed' check (status in ('lead', 'quoted', 'closed', 'lost')),
  ad_ref          text,                                    -- optional [REF-A1] or Meta ad_id from WA greeting
  notes           text,
  closed_at       timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

create index if not exists wa_sales_deals_client_idx on public.wa_sales_deals (client_id, closed_at desc);
create unique index if not exists wa_sales_deals_ext_ref_uidx
  on public.wa_sales_deals (client_id, external_ref)
  where external_ref is not null;

alter table public.client_products    enable row level security;
alter table public.client_sales_goals enable row level security;
alter table public.wa_sales_deals     enable row level security;

drop policy if exists client_products_all    on public.client_products;
drop policy if exists client_sales_goals_all on public.client_sales_goals;
drop policy if exists wa_sales_deals_all     on public.wa_sales_deals;

create policy client_products_all    on public.client_products    for all using (true) with check (true);
create policy client_sales_goals_all on public.client_sales_goals for all using (true) with check (true);
create policy wa_sales_deals_all     on public.wa_sales_deals     for all using (true) with check (true);
