-- ============================================================================
-- 0052_safe_auto_pilot.sql — limits for Ad Doctor's Auto-Pilot.
-- Run in Supabase (Digitalads / ProfMetaAds) -> SQL Editor -> Paste -> Run. Safe to run twice.
-- ============================================================================
begin;

-- The most one ad set or campaign may get per day after a raise. 0 = no limit.
alter table public.meta_ad_targets add column if not exists max_daily_budget_idr numeric not null default 0;

-- Judge an ad after 3x the target cost, not 2x: at 2x a good ad often still shows zero by bad luck.
alter table public.meta_ad_targets alter column kill_spend_multiplier set default 3.0;
update public.meta_ad_targets set kill_spend_multiplier = 3.0 where kill_spend_multiplier = 2.0;

-- Auto-Pilot can also write down why it did nothing.
alter table public.meta_rule_actions_log drop constraint if exists meta_rule_actions_log_action_type_check;
alter table public.meta_rule_actions_log add constraint meta_rule_actions_log_action_type_check
  check (action_type in ('PAUSE_AD', 'ACTIVATE_AD', 'SCALE_BUDGET', 'WARNING'));

commit;
