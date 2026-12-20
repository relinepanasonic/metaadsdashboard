-- ============================================================================
-- 0046 — Weekly keyword refill (keeps the blog autopilot's keyword pool filled)
-- Run in Supabase (ProfMetaAds) → SQL Editor → paste → Run.
-- ============================================================================
create table if not exists public.keyword_refill_log (
  id                  uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  site_id             uuid references public.search_console_sites(id) on delete cascade,
  unused_before       integer not null default 0,
  found               integer not null default 0,
  rejected_duplicates integer not null default 0,
  inserted            integer not null default 0,
  status              text not null,   -- ok | healthy | dry-run | warning | error
  error               text,
  detail              jsonb            -- what was (or would be) added, and what was rejected and why
);
create index if not exists keyword_refill_log_site_idx on public.keyword_refill_log (site_id, created_at desc);

-- Per-site settings. live = false means the weekly job only reports (dry run) and never writes.
create table if not exists public.keyword_refill_settings (
  site_id     uuid primary key references public.search_console_sites(id) on delete cascade,
  live        boolean not null default false,
  min_volume  integer not null default 10,
  blocklist   text not null default '',   -- words, comma separated
  about       text not null default ''    -- what the site is about, for the off-topic check
);

alter table public.keyword_refill_log enable row level security;
drop policy if exists keyword_refill_log_all on public.keyword_refill_log;
create policy keyword_refill_log_all on public.keyword_refill_log for all using (true) with check (true);
alter table public.keyword_refill_settings enable row level security;
drop policy if exists keyword_refill_settings_all on public.keyword_refill_settings;
create policy keyword_refill_settings_all on public.keyword_refill_settings for all using (true) with check (true);

-- Prof Toko Online is the one site that writes on the first runs; every other site starts as dry run only.
insert into public.keyword_refill_settings (site_id, live, about)
values ('744c9a37-d325-4874-b41f-6dcb8cd388a6', true, 'Panduan dan tips untuk seller Shopee, TikTok Shop dan Tokopedia: mengelola toko online, iklan, biaya admin, optimasi')
on conflict (site_id) do nothing;
