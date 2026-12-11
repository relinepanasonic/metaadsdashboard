import { createClient } from "@supabase/supabase-js";
import { FIRSTHAND_MARKER } from "@/lib/seo/constants";

// A client's blog hosted by us on their own subdomain (blog.client.com). The pages are served by the
// publisher app from network_sites rows with kind = 'client'; the articles live in network_articles.

export interface BlogProfile {
  audience?: string;
  voice?: string;
  services?: string;
  avoid?: string;
  cta_label?: string;
  cta_url?: string;
  internal_links?: { label: string; url: string }[];
  author_role?: string;
}

export interface HostedBlog {
  id: string; // network_sites.id
  siteId: string; // search_console_sites.id
  domain: string; // blog.client.com
  brand: string;
  language: "id" | "en";
  tagline: string;
  description: string;
  mainSiteUrl: string;
  accent: string;
  secondary: string;
  authorName: string;
  authorBio: string;
  contactEmail: string;
  categories: string[];
  isActive: boolean;
  profile: BlogProfile;
}

export function adminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Vercel's recommended record for a subdomain is an A record; the CNAME works as well.
export const DNS_A = "76.76.21.21";
export const DNS_TARGET = "cname.vercel-dns.com";

// A bare hostname such as blog.client.com (no protocol, path or www).
export function cleanHost(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
}
export const isHost = (h: string) => /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(h);

export function toHostedBlog(row: Record<string, unknown>, siteId: string): HostedBlog {
  const profile = (row.blog_profile && typeof row.blog_profile === "object" ? row.blog_profile : {}) as BlogProfile;
  return {
    id: row.id as string,
    siteId,
    domain: row.domain as string,
    brand: row.brand_name as string,
    language: row.language === "en" ? "en" : "id",
    tagline: (row.tagline as string) ?? "",
    description: (row.description as string) ?? "",
    mainSiteUrl: (row.main_site_url as string) ?? "",
    accent: (row.accent_color as string) ?? "#2563eb",
    secondary: (row.secondary_color as string) ?? "#0f172a",
    authorName: (row.author_name as string) ?? "",
    authorBio: (row.author_bio as string) ?? "",
    contactEmail: (row.contact_email as string) ?? "",
    categories: Array.isArray(row.categories) ? (row.categories as string[]) : [],
    isActive: Boolean(row.is_active),
    profile,
  };
}

// The hosted blog of one registered website, or null when that site still uses the FTP publisher
// (or migration 0043 has not been run yet).
export async function getHostedBlog(siteId: string): Promise<HostedBlog | null> {
  const db = adminDb();
  if (!db) return null;
  const { data: site, error } = await db.from("search_console_sites").select("blog_mode,blog_site_id").eq("id", siteId).maybeSingle();
  if (error || !site || site.blog_mode !== "hosted" || !site.blog_site_id) return null;
  const { data: row } = await db.from("network_sites").select("*").eq("id", site.blog_site_id).maybeSingle();
  return row ? toHostedBlog(row, siteId) : null;
}

// The brief the writer follows for this client. Same hard rules as every article we write: nothing invented.
export function clientSystemPrompt(b: HostedBlog): string {
  const en = b.language === "en";
  const p = b.profile;
  const links = (p.internal_links ?? []).filter((l) => l.url).slice(0, 8);
  const lang = en ? "natural English" : "Bahasa Indonesia yang natural (bukan terjemahan kaku)";
  return `Kamu penulis konten untuk blog "${b.brand}"${b.mainSiteUrl ? ` (${b.mainSiteUrl})` : ""}. Kamu menulis ATAS NAMA brand ini, jadi artikelnya harus terasa seperti bagian dari situs mereka.

TENTANG BRAND
${b.description || b.tagline || "(tidak ada deskripsi)"}
${p.services ? `Produk / layanan: ${p.services}` : ""}
${p.audience ? `Pembaca yang dituju: ${p.audience}` : ""}
${p.voice ? `Gaya bahasa: ${p.voice}` : "Gaya bahasa: jelas, ramah, langsung ke inti."}
${p.avoid ? `DILARANG KERAS menulis / mengklaim: ${p.avoid}` : ""}

ATURAN YANG TIDAK BOLEH DILANGGAR:
1. Tulis SELURUHNYA dalam ${lang}.
2. JANGAN mengarang statistik, persentase, angka pasar, harga, spesifikasi produk, atau klaim kinerja. Kalau sebuah klaim butuh angka yang tidak diberikan di atas, tulis kalimatnya tanpa angka.
3. JANGAN mengarang studi kasus, testimoni, nama pelanggan, penghargaan, atau hasil klien.
4. JANGAN menyebut regulasi/hukum kecuali kamu yakin namanya benar.
5. Artikel HARUS memuat tepat satu bagian <h2>${en ? "From Our Experience" : "Dari Pengalaman Kami"}</h2> yang isinya persis satu paragraf placeholder:
   <p>${FIRSTHAND_MARKER} — fakta nyata dari ${b.brand}: contoh pelanggan, angka asli, foto, atau kesalahan yang sering ditemui]</p>
   Jangan diisi sendiri. Tim akan mengisinya dengan data asli sebelum terbit.
6. Jawab dulu pertanyaan pembaca di 2-3 kalimat pertama, baru jelaskan.
${links.length ? `7. Sisipkan 2-3 tautan natural ke halaman berikut memakai <a href="...">teks anchor yang deskriptif</a> (jangan semua ke satu halaman):\n${links.map((l) => `   - ${l.label}: ${l.url}`).join("\n")}` : ""}
${p.cta_label ? `8. Tutup dengan satu paragraf ajakan singkat yang mengarah ke: "${p.cta_label}".` : ""}

Balas HANYA dengan bagian-bagian berikut, masing-masing diawali baris penanda persis seperti ini (BUKAN JSON, tanpa markdown fence):
===TITLE===
judul menarik, di bawah 65 karakter, memuat kata kunci utama
===SLUG===
huruf kecil-kebab-case, url-safe, di bawah 60 karakter
===META===
di bawah 155 karakter, mengandung kata kunci utama
===EXCERPT===
1 kalimat, di bawah 140 karakter
===TAG===
tepat salah satu dari: ${b.categories.join(" | ")}
===BODY===
HTML semantik bersih: hanya <p>, <h2>, <h3>, <ul>, <li>, <ol>, <strong>, <em>, <a>. 900-1300 kata. Tanpa wrapper <html>, tanpa inline style, tanpa gambar.`;
}

export function readingMinutes(html: string): number {
  const words = html.replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export interface HostedDraft {
  title: string;
  slug: string;
  meta: string;
  excerpt: string;
  html: string;
  category: string;
}

// Writes the finished article straight into the client's blog. The publisher app shows it on the next request.
export async function publishHostedArticle(blog: HostedBlog, d: HostedDraft): Promise<{ url: string }> {
  const db = adminDb();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const category = blog.categories.find((c) => c.toLowerCase() === d.category.toLowerCase()) ?? blog.categories[0] ?? "Artikel";
  const { error } = await db.from("network_articles").insert({
    site_id: blog.id,
    slug: d.slug,
    title: d.title,
    excerpt: d.excerpt,
    content_html: d.html,
    category: category,
    tags: [],
    meta_title: d.title,
    meta_description: d.meta,
    reading_minutes: readingMinutes(d.html),
    status: "published",
    published_at: new Date().toISOString(),
  });
  if (error) {
    if (/duplicate|unique/i.test(error.message)) throw new Error(`Slug "${d.slug}" sudah dipakai di blog ${blog.domain}. Ubah slug lalu coba lagi.`);
    throw new Error(error.message);
  }
  return { url: `https://${blog.domain}/artikel/${d.slug}` };
}
