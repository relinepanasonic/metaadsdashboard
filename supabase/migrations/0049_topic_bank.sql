-- Topic bank + shooting scripts (Social Media -> Topics & Scripts). Safe to run more than once.
alter table public.radar_reels add column if not exists topic text;

create table if not exists public.radar_scripts (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.social_accounts(id) on delete cascade,
  topic       text,
  reel_id     uuid references public.radar_reels(id) on delete set null,
  data        jsonb not null,
  created_by  text,
  created_at  timestamptz not null default now()
);
create index if not exists radar_scripts_account_idx on public.radar_scripts (account_id, created_at desc);
-- Server only (service role): no policy, no anon/authenticated grant.
alter table public.radar_scripts enable row level security;
grant all on public.radar_scripts to service_role;
