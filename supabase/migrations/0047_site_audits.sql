-- Website audits of client (or prospect) websites we do not manage.
create table if not exists public.site_audits (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid references public.clients(id) on delete set null,
  domain      text not null,
  score       integer not null,
  report      jsonb not null,
  created_by  text,
  created_at  timestamptz not null default now()
);
create index if not exists site_audits_client_idx on public.site_audits (client_id, created_at desc);
alter table public.site_audits enable row level security;
drop policy if exists site_audits_all on public.site_audits;
-- Signed-in staff only: the public key alone cannot read or write audits.
create policy site_audits_all on public.site_audits for all to authenticated
  using (exists (select 1 from public.app_users u where u.id = auth.uid() and u.role <> 'client'))
  with check (exists (select 1 from public.app_users u where u.id = auth.uid() and u.role <> 'client'));
