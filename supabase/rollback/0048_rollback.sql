-- EMERGENCY ONLY. Undoes 0048 and puts back the previous rules, which let ANYONE with the
-- public key read and write these tables. Use it to get the app working, then fix and rerun 0048.
begin;

grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'clients',
    'campaign_clients',
    'app_users',
    'advertiser_accounts',
    'invites',
    'audience_batches',
    'audience_records',
    'search_console_sites',
    'saved_keywords',
    'instagram_snapshots',
    'instagram_posts',
    'social_accounts',
    'facebook_snapshots',
    'facebook_posts',
    'instagram_demographics',
    'instagram_stories',
    'google_ads_accounts',
    'google_ads_campaign_daily',
    'google_ads_segment_daily',
    'google_ads_items',
    'scheduled_posts',
    'scheduled_post_targets',
    'publish_profiles',
    'scheduler_state',
    'campaign_status_log',
    'blog_upload_log',
    'threads_topics',
    'autopilot_settings',
    'reengine_bibles',
    'reengine_runs',
    'radar_accounts',
    'radar_watch',
    'radar_reels',
    'radar_briefs',
    'radar_tests',
    'drive_folders',
    'network_gsc_sites',
    'network_index_status',
    'keyword_groups',
    'keyword_refill_log',
    'keyword_refill_settings'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_all', t);
    execute format('create policy %I on public.%I for all using (true) with check (true)', t || '_all', t);
  end loop;
end $$;

drop policy if exists site_audits_all on public.site_audits;
create policy site_audits_all on public.site_audits for all to authenticated
  using (exists (select 1 from public.app_users u where u.id = auth.uid() and u.role <> 'client'))
  with check (exists (select 1 from public.app_users u where u.id = auth.uid() and u.role <> 'client'));

drop policy if exists "Public read active network_sites" on public.network_sites;
create policy "Public read active network_sites" on public.network_sites for select using (is_active = true);
drop policy if exists "Public read published network_articles" on public.network_articles;
create policy "Public read published network_articles" on public.network_articles for select using (status = 'published');

drop policy if exists social_media_read   on storage.objects;
drop policy if exists social_media_insert on storage.objects;
drop policy if exists social_media_delete on storage.objects;
create policy social_media_read   on storage.objects for select to anon, authenticated using (bucket_id = 'social-media');
create policy social_media_insert on storage.objects for insert to anon, authenticated with check (bucket_id = 'social-media');
create policy social_media_delete on storage.objects for delete to anon, authenticated using (bucket_id = 'social-media');

commit;
