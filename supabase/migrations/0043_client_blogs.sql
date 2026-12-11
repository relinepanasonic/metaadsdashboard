-- ============================================================================
-- 0043 — Client blogs hosted by us on the client's own subdomain (blog.client.com)
-- ----------------------------------------------------------------------------
-- One Blog Engine, many client websites. A client's blog is a row in network_sites with
-- kind = 'client' (same publisher app, same articles table), rendered with the brand look.
-- The client only adds ONE DNS record: CNAME  blog -> cname.vercel-dns.com
--
--   network_sites.kind          'network' (our media sites) | 'client' (a client's blog)
--   network_sites.client_id     which client owns it
--   network_sites.main_site_url the client's main website (links back, call to action)
--   network_sites.blog_profile  brand voice, audience, services, claims to avoid, CTA, links
--   search_console_sites.blog_mode     'ftp' (the existing FTP publisher) | 'hosted' (this)
--   search_console_sites.blog_site_id  the network_sites row that serves this site's blog
-- Run in Supabase (ProfMetaAds) → SQL Editor → paste → Run.
-- ============================================================================
alter table public.network_sites
  add column if not exists kind          text not null default 'network',
  add column if not exists client_id     uuid references public.clients(id) on delete set null,
  add column if not exists main_site_url text,
  add column if not exists blog_profile  jsonb not null default '{}'::jsonb;

alter table public.network_sites drop constraint if exists network_sites_kind_check;
alter table public.network_sites add constraint network_sites_kind_check check (kind in ('network', 'client'));
create index if not exists network_sites_kind_idx on public.network_sites (kind);

alter table public.search_console_sites
  add column if not exists blog_mode    text not null default 'ftp',
  add column if not exists blog_site_id uuid references public.network_sites(id) on delete set null;

alter table public.search_console_sites drop constraint if exists search_console_sites_blog_mode_check;
alter table public.search_console_sites add constraint search_console_sites_blog_mode_check check (blog_mode in ('ftp', 'hosted'));
