-- ============================================================================
-- 0048_lock_down_rls.sql
-- Closes the database to the public (anon) key and to signed-in users. The app
-- reads and writes on the server with the service role key, and checks roles there.
--
-- RUN ONLY AFTER both deployments are live and tested:
--   1. the main app (lib/supabase/db.ts uses SUPABASE_SERVICE_ROLE_KEY)
--   2. publisher-web (lists its network_sites columns instead of select *)
-- Run in Supabase (ProfMetaAds) → SQL Editor → paste → Run. Safe to run again.
-- Undo: supabase/rollback/0048_rollback.sql (reopens the database).
--
-- New tables from now on: no policy and no anon/authenticated grant is needed.
-- Always add "enable row level security"; never add "using (true)".
-- ============================================================================

begin;

-- Used by the storage upload rule, which can't read app_users on its own any more.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.app_users u where u.id = auth.uid() and u.role <> 'client') $$;
revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- 1. Drop every policy on public tables, including any made by hand in the dashboard.
do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 2. Row level security on for every table.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- 3. Take away table access as a second lock, now and for future tables.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- 4. The only public reads: what the publisher-web storefronts show.
--    network_sites is limited by column, so publish_secret is never readable.
grant select (
  id, kind, main_site_url, blog_profile, domain, brand_name, tagline, description, niche, language,
  template, accent_color, secondary_color, font_pair, logo_text, logo_url, author_name, author_bio,
  contact_email, about_html, categories, is_active, created_at
) on public.network_sites to anon;
grant select on public.network_articles to anon;

create policy "Public read active network_sites" on public.network_sites
  for select to anon using (is_active = true);
create policy "Public read published network_articles" on public.network_articles
  for select to anon using (status = 'published');

-- 5. Media bucket: staff upload from the browser; listing and deleting happen on the server.
--    The bucket stays public, so file links used by Make and Instagram keep working.
drop policy if exists social_media_read   on storage.objects;
drop policy if exists social_media_insert on storage.objects;
drop policy if exists social_media_delete on storage.objects;
create policy social_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'social-media' and public.is_staff());

commit;

-- Check: expect exactly three rows (two public reads and the staff upload).
-- A fourth row on storage.objects was made outside these migrations: review it.
select schemaname, tablename, policyname, roles, cmd
from pg_policies
where schemaname in ('public', 'storage')
order by 1, 2, 3;
