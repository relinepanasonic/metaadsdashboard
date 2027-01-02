-- ============================================================================
-- 0051_meta_ad_account_links.sql
-- Connections > Meta Business: which client each Meta ad account belongs to.
--   client : every campaign in the account counts for client_id
--   shared : several clients use the account; campaigns go by name, as before
--   ignore : leave the account out of the app
-- An account without a row here is new: it is shown, but Auto-Pilot leaves it alone.
--
-- Run in Supabase (ProfMetaAds) -> SQL Editor -> paste -> Run. Safe to run again.
-- ============================================================================

begin;

create table if not exists public.meta_ad_account_links (
  ad_account_id text primary key,   -- without "act_"
  mode          text not null check (mode in ('client', 'shared', 'ignore')),
  client_id     uuid references public.clients(id) on delete cascade,
  updated_by    text,
  updated_at    timestamptz not null default now(),
  check ((mode = 'client') = (client_id is not null))
);

create index if not exists meta_ad_account_links_client_idx on public.meta_ad_account_links (client_id);

alter table public.meta_ad_account_links enable row level security;
revoke all on public.meta_ad_account_links from anon, authenticated;
grant all on public.meta_ad_account_links to service_role;

commit;
