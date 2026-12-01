-- ============================================================================
-- 0038_seed_batch3_electronics.sql
-- Batch 3: 5 Home Electronics, Lighting, Interior & Gadget editorial sites
-- (ideal for Panasonic & home-living SEO/GEO campaigns).
-- ============================================================================

insert into public.network_sites (
  domain, brand_name, tagline, description, niche, language,
  template, accent_color, secondary_color, font_pair, logo_text,
  author_name, author_bio, contact_email, categories, warmup_until, is_active, autopilot_enabled
) values
(
  'ruangnyaman.my.id', 'Ruang Nyaman',
  'Inspirasi Hunian Sehat, Kualitas Udara & Perangkat Rumah Modern',
  'Majalah digital tentang kenyamanan hunian iklim tropis, kualitas udara dalam ruang, AC inverter, dan perangkat rumah tangga.',
  'home-appliances', 'id', 'magazine', '#0d9488', '#134e4a', 'classic', 'RN',
  'Clara Wijaya', 'Penulis gaya hidup dan kualitas hunian sehat yang fokus pada sirkulasi udara dan perangkat rumah hemat energi.',
  'redaksi@ruangnyaman.my.id', array['Udara Sehat','AC & Pendingin','Perabot Rumah','Hunian'],
  now() + interval '14 days', true, true
),
(
  'interiortropis.my.id', 'Interior Tropis',
  'Pencahayaan LED, Desain Interior & Kelistrikan Rumah Indonesia',
  'Referensi tata cahaya ruang, lampu LED hemat daya, saklar estetis, dan desain interior rumah tropis modern.',
  'lighting-interior', 'id', 'magazine', '#b45309', '#1c1917', 'editorial', 'IT',
  'Arif Kurniawan', 'Pengamat desain interior dan tata pencahayaan arsitektural untuk hunian modern di Indonesia.',
  'halo@interiortropis.my.id', array['Pencahayaan','Interior','Kelistrikan','Renovasi'],
  now() + interval '14 days', true, true
),
(
  'hunianhemat.asia', 'Hunian Hemat',
  'Berita Efisiensi Energi, Smart Home & Teknologi Elektronik Rumah',
  'Liputan tren teknologi hemat listrik, peralatan inverter, smart home, dan pengelolaan tagihan energi rumah tangga.',
  'hemat-listrik-smarthome', 'id', 'newsroom', '#15803d', '#0f172a', 'tech', 'HH',
  'Budi Hartono', 'Editor teknologi rumah tangga dan efisiensi energi yang mengulas inovasi perangkat pintar dan hemat daya.',
  'redaksi@hunianhemat.asia', array['Hemat Listrik','Smart Home','Elektronik','Teknologi'],
  now() + interval '14 days', true, true
),
(
  'pilihperabot.info', 'PilihPerabot',
  'Review Independen & Perbandingan Elektronik Rumah Tangga dan Gadget',
  'Panduan memilih AC, kulkas, mesin cuci, rice cooker, lampu LED, dan gadget rumah tangga berbasis spesifikasi serta biaya pakai.',
  'review-elektronik', 'id', 'guide', '#0369a1', '#0c4a6e', 'modern', 'PP',
  'Tim Uji PilihPerabot', 'Tim pengulas independen yang membandingkan spesifikasi, konsumsi watt, dan daya tahan elektronik rumah tangga.',
  'riset@pilihperabot.info', array['Perbandingan','Elektronik Dapur','Gadget','Checklist Beli'],
  now() + interval '14 days', true, true
),
(
  'tipshunian.blog', 'TipsHunian',
  'Panduan praktis merawat AC, lampu, kulkas, mesin cuci, dan kelistrikan rumah.',
  'Blog tutorial singkat dan checklist perawatan elektronik rumah tangga agar awet dan hemat listrik.',
  'perawatan-elektronik', 'id', 'minimal', '#4f46e5', '#1e1b4b', 'modern', 'TH',
  'Dewi Anggraini', 'Penulis panduan praktis perawatan rumah tangga dan pemeliharaan perangkat listrik sehari-hari.',
  'halo@tipshunian.blog', array['Perawatan AC','Tips Listrik','Dapur & Cuci','FAQ Rumah'],
  now() + interval '14 days', true, true
)
on conflict (domain) do update set
  brand_name = excluded.brand_name,
  tagline = excluded.tagline,
  niche = excluded.niche,
  template = excluded.template,
  accent_color = excluded.accent_color,
  autopilot_enabled = true,
  updated_at = now();
