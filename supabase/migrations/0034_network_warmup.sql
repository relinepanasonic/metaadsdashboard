-- ============================================================================
-- 0034_network_warmup.sql
-- Adds per-site Auto-Warmup controls to network_sites and enables Batch 1
-- (the first 5 diverse domains) for daily automated warmup publishing.
-- ============================================================================

alter table public.network_sites
  add column if not exists autopilot_enabled      boolean not null default false,
  add column if not exists last_autopublished_at  timestamptz,
  add column if not exists last_autopublish_error text;

-- Enable Auto-Warmup for Batch 1 (5 diverse domains)
update public.network_sites
set autopilot_enabled = true
where domain in (
  'beeseen.id',
  'kilasniaga.my.id',
  'cekrekomendasi.info',
  'catatandigital.online',
  'wawasanbisnis.asia'
);
