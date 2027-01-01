-- ============================================================================
-- 0041_meta_ad_doctor.sql
-- Phase 1 & 2: Per-workspace Meta Ads KPI targets, diagnostic thresholds,
-- Auto-Rules engine settings (Approval Mode vs Auto-Pilot), and action log.
--
-- Run in Supabase -> SQL Editor -> Paste -> Run.
-- ============================================================================

create table if not exists public.meta_ad_targets (
  client_id             text primary key,
  client_name           text not null default '',
  target_cpa_idr        numeric not null default 20000,   -- target Cost per Lead / Result (IDR)
  min_roas              numeric not null default 3.0,     -- target ROAS (for sales campaigns)
  kill_spend_multiplier numeric not null default 2.0,     -- flag/pause if spend >= Nx target CPA with 0 results
  max_frequency         numeric not null default 3.5,     -- ad fatigue threshold
  scale_step_pct        int not null default 20,          -- safe budget increase % (15-20% keeps learning stable)
  min_hook_rate         numeric not null default 25,      -- target 3-sec video view rate (%)
  min_ctr               numeric not null default 1.2,     -- target CTR (%)
  monthly_budget_idr    numeric not null default 0,       -- optional monthly spend goal
  auto_execute          boolean not null default false,   -- false = Approval Mode (safe default), true = Auto-Pilot
  updated_at            timestamptz not null default now()
);

create table if not exists public.meta_rule_actions_log (
  id              uuid primary key default gen_random_uuid(),
  client_id       text not null,
  client_name     text not null default '',
  ad_account_id   text not null default '',
  object_id       text not null,
  object_name     text not null default '',
  action_type     text not null check (action_type in ('PAUSE_AD', 'ACTIVATE_AD', 'SCALE_BUDGET')),
  reason          text not null default '',
  mode            text not null default 'manual' check (mode in ('manual', 'auto')),
  acted_by        text not null default 'system',
  details         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

create index if not exists meta_rule_actions_log_client_idx
  on public.meta_rule_actions_log (client_id, created_at desc);

alter table public.meta_ad_targets enable row level security;
alter table public.meta_rule_actions_log enable row level security;

drop policy if exists meta_ad_targets_all on public.meta_ad_targets;
create policy meta_ad_targets_all on public.meta_ad_targets for all using (true) with check (true);

drop policy if exists meta_rule_actions_log_all on public.meta_rule_actions_log;
create policy meta_rule_actions_log_all on public.meta_rule_actions_log for all using (true) with check (true);
