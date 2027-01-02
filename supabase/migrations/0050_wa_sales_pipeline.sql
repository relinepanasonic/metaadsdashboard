-- ============================================================================
-- 0050_wa_sales_pipeline.sql
-- WA Sales: the sales pipeline of Oli Fefe Chatbot, and the stage that counts
-- as a success. Also lets the chatbot webhook save deals (see 1).
--
-- Run in Supabase (ProfMetaAds) -> SQL Editor -> paste -> Run, BEFORE deploying.
-- Safe to run again. Needs 0042. No data is removed.
-- ============================================================================

begin;

-- 1. The webhook updates a deal it already knows by (client_id, external_ref). Postgres
--    cannot use a partial unique index for that, so every deal with an external_ref was
--    refused. Manual deals (external_ref is null) may still repeat: nulls are never equal.
drop index if exists public.wa_sales_deals_ext_ref_uidx;
create unique index wa_sales_deals_ext_ref_uidx
  on public.wa_sales_deals (client_id, external_ref);

-- 2. The exact pipeline stage, when each stage was reached, and where the lead came from.
alter table public.wa_sales_deals add column if not exists stage        text;
alter table public.wa_sales_deals add column if not exists reached      jsonb not null default '{}'::jsonb;  -- {"Lead": "2027-01-02T03:00:00Z", "Invoice": "..."}
alter table public.wa_sales_deals add column if not exists lead_channel text;                                -- meta_ads, google_ads, organic...

-- 3. From which stage a lead counts as a success, per workspace.
alter table public.client_sales_goals add column if not exists success_stage text not null default 'Invoice';

-- 4. 0042 made these tables open to everyone; the app only uses the service role (see 0048).
drop policy if exists client_products_all    on public.client_products;
drop policy if exists client_sales_goals_all on public.client_sales_goals;
drop policy if exists wa_sales_deals_all     on public.wa_sales_deals;
revoke all on public.client_products, public.client_sales_goals, public.wa_sales_deals from anon, authenticated;
grant all on public.client_products, public.client_sales_goals, public.wa_sales_deals to service_role;

commit;
