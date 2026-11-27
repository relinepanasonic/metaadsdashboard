-- ============================================================================
-- 0033_media_network.sql
-- Multi-tenant News / Blog Media Network powered by one shared Supabase DB.
-- One lightweight storefront codebase (publisher-web/) serves 1..N domains by
-- resolving the incoming Host header against network_sites.
--
-- Run this in Supabase -> SQL Editor -> paste -> Run.
-- ============================================================================

-- 1. Publisher domains (each row = 1 independent news/blog brand)
create table if not exists public.network_sites (
  id                uuid primary key default gen_random_uuid(),
  domain            text not null unique,                 -- e.g. 'wawasanbisnis.my.id' (lowercase, no protocol/www)
  brand_name        text not null,                        -- e.g. 'Wawasan Bisnis'
  tagline           text not null default '',
  description       text not null default '',
  niche             text not null default 'general',      -- e.g. 'umkm', 'tech', 'home-care', 'finance'
  language          text not null default 'id',           -- 'id' | 'en'
  template          text not null default 'newsroom'
    check (template in ('newsroom', 'magazine', 'minimal', 'guide')),
  accent_color      text not null default '#0f766e',      -- primary brand color
  secondary_color   text not null default '#0f172a',      -- header/secondary accent
  font_pair         text not null default 'editorial'
    check (font_pair in ('editorial', 'modern', 'classic', 'tech')),
  logo_text         text,                                 -- optional short monogram / wordmark
  logo_url          text,
  author_name       text not null default 'Tim Redaksi',
  author_bio        text not null default 'Jurnalis dan analis independen yang meliput tren industri, bisnis, dan panduan praktis.',
  contact_email     text not null default 'redaksi@example.com',
  about_html        text not null default '',
  categories        text[] not null default array['Berita', 'Panduan', 'Analisis', 'Tips'],
  publish_secret    text not null default encode(gen_random_bytes(24), 'hex'),
  warmup_until      timestamptz,                          -- before this date, autopilot avoids client links
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists network_sites_domain_idx on public.network_sites (lower(domain));

-- 2. Published articles per site
create table if not exists public.network_articles (
  id                uuid primary key default gen_random_uuid(),
  site_id           uuid not null references public.network_sites(id) on delete cascade,
  slug              text not null,
  title             text not null,
  excerpt           text not null default '',
  content_html      text not null,
  cover_image_url   text,
  cover_image_alt   text,
  category          text not null default 'Berita',
  tags              text[] not null default '{}',
  author_name       text,                                 -- overrides site.author_name if set
  key_takeaways     text[] not null default '{}',         -- GEO / AI Overview summary bullets
  faq_items         jsonb not null default '[]'::jsonb,   -- [{ "q": "...", "a": "..." }] for FAQPage schema
  meta_title        text,
  meta_description  text,
  reading_minutes   int not null default 4,
  is_featured       boolean not null default false,
  status            text not null default 'published'
    check (status in ('draft', 'published', 'archived')),
  published_at      timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (site_id, slug)
);

create index if not exists network_articles_site_pub_idx
  on public.network_articles (site_id, status, published_at desc);

create index if not exists network_articles_site_cat_idx
  on public.network_articles (site_id, category, published_at desc);

-- 3. Backlink ledger (tracks every contextual client link placed across the network)
create table if not exists public.network_backlinks (
  id                uuid primary key default gen_random_uuid(),
  site_id           uuid not null references public.network_sites(id) on delete cascade,
  article_id        uuid not null references public.network_articles(id) on delete cascade,
  client_name       text,
  target_url        text not null,
  anchor_text       text not null,
  rel_attr          text not null default 'dofollow',     -- 'dofollow' | 'nofollow' | 'sponsored'
  created_at        timestamptz not null default now()
);

create index if not exists network_backlinks_site_idx on public.network_backlinks (site_id);
create index if not exists network_backlinks_target_idx on public.network_backlinks (target_url);

-- 4. Row Level Security: public read for active sites & published articles
alter table public.network_sites enable row level security;
alter table public.network_articles enable row level security;
alter table public.network_backlinks enable row level security;

drop policy if exists "Public read active network_sites" on public.network_sites;
create policy "Public read active network_sites"
  on public.network_sites for select
  using (is_active = true);

drop policy if exists "Public read published network_articles" on public.network_articles;
create policy "Public read published network_articles"
  on public.network_articles for select
  using (status = 'published');

-- Note: inserts/updates/deletes are performed via SUPABASE_SERVICE_ROLE_KEY from the
-- agency dashboard or the authenticated /api/publish webhook.
