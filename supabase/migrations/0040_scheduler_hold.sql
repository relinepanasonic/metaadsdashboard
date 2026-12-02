-- ============================================================================
-- 0040_scheduler_hold.sql
-- Adds 'hold' status to scheduled_posts (blocked from all publishing runners:
-- Make.com IG/TikTok/YouTube, direct Threads, and direct Facebook) and puts
-- all Son, Primus, and Ms Pan video/reel posts starting tomorrow (Dec 3 WIB)
-- on HOLD until Panasonic compliance is resolved.
-- ============================================================================

-- 1. Allow 'hold' in scheduled_posts.status
alter table public.scheduled_posts
  drop constraint if exists scheduled_posts_status_check;

alter table public.scheduled_posts
  add constraint scheduled_posts_status_check
  check (status in ('draft', 'scheduled', 'hold', 'cancelled'));

-- 2. Hold all Son, Primus, and Ms Pan (Miss Pan / MsPan) videos starting tomorrow (2026-12-03 00:00 WIB)
update public.scheduled_posts sp
set status = 'hold',
    updated_at = now()
where sp.status = 'scheduled'
  and sp.content_type in ('reel', 'video')
  and sp.scheduled_at >= '2026-12-03T00:00:00+07:00'::timestamptz
  and (
    sp.caption ~* '\m(son|primus|mspan|misspan|ms\.?\s*pan|miss\s*pan)\M'
    or sp.media::text ~* '(son|primus|mspan|misspan|ms[_ .-]?pan|miss[_ .-]?pan)'
    or exists (
      select 1 from public.clients c
      where c.id = sp.client_id
        and c.name ~* '(son|primus|mspan|misspan|ms\.?\s*pan|miss\s*pan|panasonic|reline)'
    )
    or exists (
      select 1 from public.scheduled_post_targets t
      where t.post_id = sp.id
        and t.handle ~* '(son|primus|mspan|misspan|panasonic|reline)'
    )
  );

-- 3. Show the held posts so you can verify immediately
select
  sp.id,
  c.name as client,
  sp.status,
  sp.content_type,
  to_char(sp.scheduled_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') as scheduled_wib,
  left(sp.caption, 80) as caption_preview
from public.scheduled_posts sp
left join public.clients c on c.id = sp.client_id
where sp.status = 'hold'
order by sp.scheduled_at asc;
