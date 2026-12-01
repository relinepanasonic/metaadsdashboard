-- ============================================================================
-- 0037_enable_all_warmup_and_covers.sql
-- 1. Enables Auto-Warmup on ALL 10 Media Network sites (Vercel + Netlify).
-- 2. Backfills crisp, niche-matched editorial cover images onto existing articles
--    that were published without a cover photo.
-- ============================================================================

update public.network_sites
set autopilot_enabled = true
where is_active = true;

-- Backfill cover photos on the 10 initial articles
update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'strategi-menaikkan-omzet-toko-online-shopee-tiktok-shop-2026' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'kapan-umkm-menggunakan-jasa-enabler-ecommerce-analisis-roi' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1432888498266-38ffec3eaf0a?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'panduan-optimasi-meta-ads-cpas-seller-marketplace-indonesia' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1563013544-824ae1b704d3?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'checklist-audit-toko-marketplace-penyebab-konversi-rendah' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'perilaku-belanja-live-commerce-indonesia-2026-margin-seller' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'cara-mudah-mencari-jadwal-misa-katolik-terdekat-saat-bepergian' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1504052434569-70ad5836ab65?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'panduan-membaca-alkitab-katolik-73-kitab-online-untuk-pemula' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1519491050282-cf00c82424b4?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'rekomendasi-platform-digital-katolik-indonesia-jadwal-misa-alkitab' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1507692049790-de58290a4334?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'perbandingan-bacaan-liturgi-renungan-katolik-buku-cetak-vs-digital' and cover_image_url is null;

update public.network_articles set
  cover_image_url = 'https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1200&q=80',
  cover_image_alt = title
where slug = 'transformasi-digital-komunitas-iman-indonesia-terhubung-daring' and cover_image_url is null;
