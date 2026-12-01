// Lightweight RSS Trend Radar (Google News Indonesia headlines only — zero article scraping)
// + curated, license-free editorial Unsplash cover photo selector per niche.

export interface TrendHeadline {
  title: string;
  source: string;
  pubDate: string;
}

const NICHE_RSS_QUERIES: Record<string, string> = {
  "niaga-ritel": "ekonomi ritel UMKM Indonesia",
  "bisnis-strategi": "strategi bisnis perusahaan Indonesia",
  "umkm-ecommerce": "UMKM Shopee TikTok Shop Tokopedia",
  "digital-marketing-tech": "digital marketing SEO AI bisnis Indonesia",
  "riset-pasar-konsumen": "tren konsumen belanja online Indonesia",
  "branding-social-media": "branding media sosial kreator Indonesia",
  "gaya-hidup-lokal": "gaya hidup hunian rumah Indonesia",
  "review-rekomendasi": "tips memilih layanan produk terbaik Indonesia",
  "perbandingan-produk": "perbandingan harga layanan digital Indonesia",
  "panduan-praktis": "panduan tips praktis keuangan rumah Indonesia",
  "home-appliances": "AC inverter air purifier kulkas mesin cuci rumah Indonesia",
  "lighting-interior": "lampu LED pencahayaan desain interior rumah tropis Indonesia",
  "hemat-listrik-smarthome": "hemat listrik rumah smart home elektronik inverter Indonesia",
  "review-elektronik": "rekomendasi elektronik rumah tangga gadget terbaik Indonesia",
  "perawatan-elektronik": "cara merawat AC kulkas mesin cuci lampu LED rumah",
};

function decodeXmlEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export async function fetchTrendHeadlineForNiche(niche: string, avoidTitles: string[] = []): Promise<TrendHeadline | null> {
  const query = NICHE_RSS_QUERIES[niche.toLowerCase()] || `${niche} Indonesia`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=id&gl=ID&ceid=ID:id`;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": "RelineEditorialRadar/1.0" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const xml = await res.text();

    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 15);
    const avoidWords = avoidTitles.map((t) => t.toLowerCase());

    for (const m of items) {
      const block = m[1];
      const rawTitle = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
      const pubDate = decodeXmlEntities(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "");
      if (!rawTitle || rawTitle.length < 20) continue;

      // Google News titles end with " - Source Name"
      const parts = rawTitle.split(" - ");
      const source = parts.length > 1 ? parts.pop()!.trim() : "Google News";
      const cleanTitle = parts.join(" - ").trim();
      if (!cleanTitle) continue;

      // Skip if too similar to any recently published title on this site
      const keyTokens = cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, "")
        .split(/\s+/)
        .filter((w) => w.length > 4)
        .slice(0, 5);
      const overlaps =
        keyTokens.length >= 2 &&
        avoidWords.some((existing) => keyTokens.filter((tok) => existing.includes(tok)).length >= 3);
      if (overlaps) continue;

      return { title: cleanTitle, source, pubDate };
    }
    return null;
  } catch {
    return null;
  }
}

// Verified, high-res editorial Unsplash cover photos grouped by niche.
const COVER_POOLS: Record<string, string[]> = {
  business: [
    "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1521791136064-7986c2920216?auto=format&fit=crop&w=1200&q=80",
  ],
  ecommerce: [
    "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1563013544-824ae1b704d3?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1472851294608-062f824d29cc?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1556740738-b6a63e27c4df?auto=format&fit=crop&w=1200&q=80",
  ],
  digital: [
    "https://images.unsplash.com/photo-1432888498266-38ffec3eaf0a?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1504868584819-f8e8b4b6d7e3?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1533750349088-cd871a92f312?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=80",
  ],
  lifestyle: [
    "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1505691938895-1758d7feb511?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1519710164239-da123dc03ef4?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1200&q=80",
  ],
  guide: [
    "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1488190211105-8b0e65b80b4e?auto=format&fit=crop&w=1200&q=80",
  ],
  faith: [
    "https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1504052434569-70ad5836ab65?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1519491050282-cf00c82424b4?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1507692049790-de58290a4334?auto=format&fit=crop&w=1200&q=80",
  ],
  lighting: [
    "https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1200&q=80",
  ],
  electronics: [
    "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1585771724684-38269d6639fd?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1593642632559-0c6d3fc62b89?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1545259741-2ea3ebf61fa3?auto=format&fit=crop&w=1200&q=80",
  ],
};

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

export function pickCoverImage(niche: string, titleOrSlug: string): { url: string; alt: string } {
  const text = `${niche} ${titleOrSlug}`.toLowerCase();
  let poolKey = "business";
  if (/misa|katolik|alkitab|iman|gereja|rohani|kristen/.test(text)) poolKey = "faith";
  else if (/lampu|lighting|cahaya|interior|tropis|saklar/.test(text)) poolKey = "lighting";
  else if (/elektronik|gadget|perabot|inverter|listrik|smart home|ac\b|kulkas|mesin cuci|air purifier/.test(text)) poolKey = "electronics";
  else if (/shopee|tokopedia|tiktok|marketplace|umkm|seller|toko online|commerce/.test(text)) poolKey = "ecommerce";
  else if (/digital|seo|iklan|ads|tech|branding|sosial media|kreator/.test(text)) poolKey = "digital";
  else if (/hunian|rumah|gaya hidup|lokal|kuliner|ac\b|udara/.test(text)) poolKey = "lifestyle";
  else if (/panduan|rekomendasi|komparasi|perbandingan|checklist|cara/.test(text)) poolKey = "guide";

  const pool = COVER_POOLS[poolKey] || COVER_POOLS.business;
  const idx = hashString(titleOrSlug) % pool.length;
  return {
    url: pool[idx],
    alt: titleOrSlug.slice(0, 120),
  };
}
