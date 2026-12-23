// Reads a website from the outside (no access to it needed) and scores it with fixed rules,
// so two audits of the same or different websites can be compared fairly.
import { lookup } from "node:dns/promises";

export type Owner = "developer" | "tim" | "klien";
export interface Finding {
  id: string;
  category: "Teknis" | "Halaman" | "Konten" | "Lokal & Konversi";
  title: string;
  why: string;
  fix: string;
  owner: Owner;
  month: 1 | 2 | 3;
  max: number;
  lost: number;
  detail?: string;
  pages?: string[];
}
export interface PageInfo {
  url: string; status: number; ms: number; title: string; description: string; h1: string[];
  words: number; images: number; noAlt: number; lang: string; noindex: boolean; canonical: string;
}
export interface Audit {
  domain: string; url: string; checkedAt: string; score: number;
  categories: { name: string; score: number; max: number }[];
  findings: Finding[]; // only the problems
  passed: string[];
  pages: PageInfo[];
  facts: { label: string; value: string }[];
}

const UA = "Mozilla/5.0 (compatible; SiteAudit/1.0)";
const privateIp = (ip: string) => {
  const v4 = ip.replace(/^::ffff:/i, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return /^(0|10|127)\./.test(v4) || /^169\.254\./.test(v4) || /^192\.168\./.test(v4) || /^172\.(1[6-9]|2\d|3[01])\./.test(v4) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(v4);
  return /^(::1?|f[cd]|fe[89ab])/i.test(v4);
};

// Only public websites: never let an address typed into the form reach our own network.
async function assertPublic(u: URL) {
  if (!/^https?:$/.test(u.protocol) || (u.port && u.port !== "80" && u.port !== "443") || !u.hostname.includes(".")) throw new Error("Alamat website tidak valid.");
  const found = await lookup(u.hostname, { all: true }).catch(() => []);
  if (!found.length) throw new Error(`Website ${u.hostname} tidak ditemukan.`);
  if (found.some((a) => privateIp(a.address))) throw new Error("Alamat website tidak valid.");
}

interface Res { status: number; url: string; body: string; headers: Headers; ms: number; error: string }
async function get(address: string, hops: string[] = []): Promise<Res> {
  const started = Date.now();
  const fail = (error: string): Res => ({ status: 0, url: address, body: "", headers: new Headers(), ms: Date.now() - started, error });
  try {
    let current = new URL(address);
    for (let i = 0; i < 6; i++) {
      await assertPublic(current);
      const r = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(12000), headers: { "User-Agent": UA } });
      hops.push(r.headers.get("x-powered-by") ?? "");
      const next = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && next) { current = new URL(next, current); continue; }
      const type = r.headers.get("content-type") ?? "";
      const body = /text|html|xml/i.test(type) ? (await r.text()).slice(0, 2_000_000) : "";
      return { status: r.status, url: current.href, body, headers: r.headers, ms: Date.now() - started, error: "" };
    }
    return fail("too many redirects");
  } catch (e) {
    const cause = (e as { cause?: { code?: string } }).cause?.code;
    return fail(cause || (e instanceof Error ? e.message : String(e)));
  }
}

const decode = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string) => decode(tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"))?.slice(1).find((v) => v !== undefined) ?? "");
const meta = (html: string, name: string) => { const t = (html.match(/<meta\b[^>]*>/gi) ?? []).find((m) => attr(m, "name").toLowerCase() === name || attr(m, "property").toLowerCase() === name); return t ? attr(t, "content").trim() : ""; };
// The visible text, cut into blocks, so menus and footers repeated on every page can be left out of the word count.
const blocks = (html: string) => decode(html.replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<\/?(p|div|li|h[1-6]|ul|ol|section|article|header|footer|nav|br|tr|td|a)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "))
  .split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);

const ASSET = /\.(jpe?g|png|gif|webp|svg|pdf|zip|mp4|mp3|css|js|xml|ico|docx?|xlsx?)$/i;
const sameSite = (a: string, b: string) => a.replace(/^www\./, "") === b.replace(/^www\./, "");
const locs = (xml: string) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/g)].map((m) => decode(m[1]));

export function cleanAddress(input: string): string {
  const s = input.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s)) throw new Error("Tulis alamat website, contoh: arvian.id");
  return s;
}

export async function auditSite(input: string, maxPages = 30): Promise<Audit> {
  const host = cleanAddress(input);
  const hops: string[] = [];
  let home = await get(`https://${host}/`, hops);
  let httpsError = "";
  if (!home.status) { httpsError = home.error; home = await get(`http://${host}/`, hops); }
  if (!home.status || home.status >= 400 || !home.body) throw new Error(`Website tidak bisa dibuka (${home.status || home.error}).`);
  const origin = new URL(home.url).origin;
  const hostname = new URL(home.url).hostname;

  const [plain, robots, missing] = await Promise.all([get(`http://${host}/`), get(`${origin}/robots.txt`), get(`${origin}/halaman-cek-audit-404-xyz`)]);

  // Sitemap: the one robots.txt names, else the usual addresses.
  const named = robots.status === 200 ? robots.body.match(/^sitemap:\s*(\S+)/im)?.[1] : undefined;
  let sitemap = "";
  for (const address of [named, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`].filter(Boolean) as string[]) {
    const r = await get(address);
    if (r.status === 200 && /<(urlset|sitemapindex)/i.test(r.body)) { sitemap = r.body; break; }
  }
  let listed = locs(sitemap);
  let dates: string[] = sitemap.match(/<lastmod>[^<]+/g) ?? [];
  if (/<sitemapindex/i.test(sitemap)) {
    const parts = await Promise.all(listed.slice(0, 8).map((u) => get(u)));
    listed = parts.flatMap((p) => locs(p.body));
    dates = parts.flatMap((p) => p.body.match(/<lastmod>[^<]+/g) ?? []);
  }
  const lastUpdate = dates.map((d) => d.slice(9, 19)).sort().pop() ?? "";

  // Which pages to read: the home page, its own links, then the sitemap.
  const norm = (raw: string): string | null => {
    try {
      const u = new URL(raw, home.url);
      if (!sameSite(u.hostname, hostname) || u.search || ASSET.test(u.pathname) || /\/(wp-admin|wp-login|cart|checkout|feed|tag|author)(\/|$)/i.test(u.pathname)) return null;
      return origin + u.pathname.replace(/\/+$/, "") + "/";
    } catch { return null; }
  };
  const linked = [...home.body.matchAll(/<a\b[^>]*>/gi)].map((m) => attr(m[0], "href")).filter((h) => h && !h.startsWith("#") && !/^(mailto|tel|javascript):/i.test(h));
  const targets = [...new Set([home.url, ...linked, ...listed].map(norm).filter(Boolean) as string[])].slice(0, maxPages);

  const fetched: Res[] = [];
  for (let i = 0; i < targets.length; i += 4) {
    const batch = await Promise.all(targets.slice(i, i + 4).map((u) => (u === norm(home.url) ? Promise.resolve(home) : get(u))));
    fetched.push(...batch);
    if (fetched.reduce((a, r) => a + r.ms, 0) > 240_000) break; // a very slow website: score what we have
  }
  const good = fetched.filter((r) => r.status === 200 && /<html|<!doctype/i.test(r.body));
  const unique = [...new Map(good.map((r) => [norm(r.url) ?? r.url, r])).values()];
  const textBlocks = unique.map((r) => blocks(r.body));
  const seen = new Map<string, number>();
  textBlocks.forEach((b) => new Set(b).forEach((line) => seen.set(line, (seen.get(line) ?? 0) + 1)));
  const shared = (line: string) => unique.length >= 4 && (seen.get(line) ?? 0) > unique.length * 0.6;

  const pages: PageInfo[] = unique.map((r, i) => {
    const images = r.body.match(/<img\b[^>]*>/gi) ?? [];
    return {
      url: r.url, status: r.status, ms: r.ms,
      title: strip(r.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ""),
      description: meta(r.body, "description"),
      h1: [...r.body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => strip(m[1])).filter(Boolean),
      words: textBlocks[i].filter((l) => !shared(l)).join(" ").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length,
      images: images.length,
      noAlt: images.filter((t) => !attr(t, "alt").trim()).length,
      lang: attr(r.body.match(/<html\b[^>]*>/i)?.[0] ?? "", "lang"),
      noindex: /noindex/i.test(meta(r.body, "robots")),
      canonical: attr((r.body.match(/<link\b[^>]*>/gi) ?? []).find((l) => attr(l, "rel").toLowerCase() === "canonical") ?? "", "href"),
    };
  });

  // ---- scoring ----
  const findings: Finding[] = [];
  const passed: string[] = [];
  const max: Record<string, number> = {};
  // share: 0 = fine, 1 = the whole deduction. Anything in between is proportional to how much is affected.
  const rule = (f: Omit<Finding, "lost">, share: number, ok: string) => {
    max[f.category] = (max[f.category] ?? 0) + f.max;
    const lost = Math.round(Math.min(1, Math.max(0, share)) * f.max * 10) / 10;
    if (lost > 0) findings.push({ ...f, lost });
    else passed.push(ok);
  };
  const total = pages.length || 1;
  const path = (u: string) => decodeURI(new URL(u).pathname);
  const where = (list: PageInfo[]) => list.map((p) => path(p.url)).slice(0, 12);
  const of = (list: PageInfo[]) => `${list.length} dari ${pages.length} halaman`;
  const homePage = pages.find((p) => norm(p.url) === norm(home.url)) ?? pages[0];
  const all = good.map((r) => r.body).join("\n");
  const brand = hostname.replace(/^www\./, "").split(".")[0];

  // Teknis (30)
  rule({ id: "https", category: "Teknis", max: 7, month: 1, owner: "developer", title: "HTTPS bermasalah", why: "Browser menampilkan peringatan dan Google menurunkan peringkat.", fix: "Pasang atau perbaiki sertifikat SSL (Let's Encrypt gratis).", detail: httpsError }, httpsError || !home.url.startsWith("https:") ? 1 : 0, "HTTPS aktif");
  rule({ id: "redirect", category: "Teknis", max: 3, month: 1, owner: "developer", title: "Versi http tidak dialihkan ke https", why: "Google bisa menganggapnya dua website berbeda.", fix: "Alihkan (301) semua alamat http ke https." }, plain.status && !plain.url.startsWith("https:") ? 1 : 0, "http dialihkan ke https");
  rule({ id: "sitemap", category: "Teknis", max: 5, month: 1, owner: "developer", title: "Sitemap tidak ditemukan", why: "Sitemap membantu Google menemukan semua halaman.", fix: "Aktifkan sitemap (plugin SEO sudah menyediakan) dan daftarkan di Google Search Console." }, listed.length ? 0 : 1, "Sitemap tersedia");
  rule({ id: "robots", category: "Teknis", max: 3, month: 1, owner: "developer", title: robots.status === 200 ? "robots.txt memblokir seluruh website" : "robots.txt tidak ada", why: "File ini mengatur halaman mana yang boleh dibaca Google.", fix: "Sediakan robots.txt yang mengizinkan Google dan menyebut alamat sitemap." }, robots.status !== 200 ? 0.5 : /user-agent:\s*\*\s*[\r\n]+\s*disallow:\s*\/\s*($|[\r\n])/i.test(robots.body) ? 1 : 0, "robots.txt sudah benar");
  const hidden = pages.filter((p) => p.noindex);
  rule({ id: "noindex", category: "Teknis", max: 4, month: 1, owner: "developer", title: "Ada halaman yang disembunyikan dari Google (noindex)", why: "Halaman ini tidak akan muncul di pencarian.", fix: "Hapus noindex pada halaman yang seharusnya bisa dicari.", detail: of(hidden), pages: where(hidden) }, hidden.includes(homePage) ? 1 : hidden.length / total, "Tidak ada halaman yang disembunyikan");
  const broken = fetched.filter((r) => r.status >= 400 || !r.status);
  rule({ id: "broken", category: "Teknis", max: 3, month: 1, owner: "developer", title: "Ada link atau halaman yang rusak", why: "Pengunjung keluar dan Google membuang waktu di halaman error.", fix: "Perbaiki link atau alihkan ke halaman yang benar.", detail: `${broken.length} link rusak`, pages: broken.slice(0, 12).map((r) => path(r.url)) }, broken.length / 3, "Tidak ditemukan link rusak");
  rule({ id: "404", category: "Teknis", max: 2, month: 2, owner: "developer", title: "Halaman yang tidak ada tidak mengembalikan error 404", why: "Google bisa mengindeks halaman kosong.", fix: "Atur server agar alamat yang tidak ada mengembalikan status 404." }, missing.status === 200 ? 1 : 0, "Halaman 404 benar");
  const avg = Math.round(pages.reduce((a, p) => a + p.ms, 0) / total);
  rule({ id: "speed", category: "Teknis", max: 3, month: 2, owner: "developer", title: "Server lambat merespons", why: "Website lambat membuat pengunjung pergi.", fix: "Pakai cache, kompres gambar, atau tingkatkan hosting.", detail: `Rata-rata ${(avg / 1000).toFixed(1)} detik per halaman` }, avg > 3000 ? 1 : avg > 1500 ? 0.5 : 0, "Respons server cepat");
  const php = hops.join(" ").match(/PHP\/(\d+)\.(\d+)/);
  rule({ id: "php", category: "Teknis", max: 0, month: 2, owner: "developer", title: "Versi PHP sudah usang", why: "Tidak lagi menerima pembaruan keamanan; rawan diretas.", fix: "Backup dulu, lalu minta hosting menaikkan versi PHP.", detail: php?.[0] ?? "" }, 0, "Tidak terdeteksi software server usang");
  if (php && +php[1] < 8) { passed.pop(); findings.push({ id: "php", category: "Teknis", max: 0, lost: 0, month: 2, owner: "developer", title: "Versi PHP sudah usang (risiko keamanan)", why: "Tidak lagi menerima pembaruan keamanan; rawan diretas.", fix: "Backup dulu, lalu minta hosting menaikkan versi PHP.", detail: php[0] }); }

  // Halaman (35)
  const weakHome = !homePage.title || homePage.title.length < 25 || new RegExp(`^${brand}\\W*(${brand}|home|beranda)?$`, "i").test(homePage.title);
  rule({ id: "home-title", category: "Halaman", max: 8, month: 1, owner: "tim", title: "Judul halaman utama tidak menjelaskan bisnisnya", why: "Judul adalah sinyal terpenting di Google dan yang pertama dibaca calon pelanggan.", fix: "Format: [Layanan utama] di [Kota] | [Nama brand], 50–60 karakter.", detail: homePage.title ? `Sekarang: "${homePage.title}"` : "Judul kosong" }, weakHome ? 1 : 0, "Judul halaman utama jelas");
  const titles = new Map<string, number>(); pages.forEach((p) => titles.set(p.title, (titles.get(p.title) ?? 0) + 1));
  const badTitle = pages.filter((p) => !p.title || p.title.length < 25 || p.title.length > 65 || (titles.get(p.title) ?? 0) > 1);
  rule({ id: "titles", category: "Halaman", max: 7, month: 1, owner: "tim", title: "Judul halaman kosong, terlalu pendek, terlalu panjang, atau kembar", why: "Google sulit membedakan halaman dan memotong judul yang panjang.", fix: "Beri setiap halaman judul unik 30–60 karakter berisi layanan dan kota.", detail: of(badTitle), pages: where(badTitle) }, badTitle.length / total, "Judul semua halaman baik");
  const noDesc = pages.filter((p) => !p.description);
  rule({ id: "desc", category: "Halaman", max: 7, month: 1, owner: "tim", title: "Meta description belum diisi", why: "Ini teks di bawah judul pada hasil pencarian; tanpa itu Google memotong teks sembarangan.", fix: "Tulis 120–155 karakter per halaman, dengan ajakan menghubungi.", detail: of(noDesc), pages: where(noDesc) }, noDesc.length / total, "Meta description lengkap");
  const badH1 = pages.filter((p) => p.h1.length !== 1);
  rule({ id: "h1", category: "Halaman", max: 6, month: 1, owner: "developer", title: "Heading utama (H1) tidak ada atau lebih dari satu", why: "H1 memberi tahu Google topik halaman.", fix: "Satu H1 per halaman, berisi nama layanan dan kota.", detail: of(badH1), pages: where(badH1) }, badH1.length / total, "Setiap halaman punya satu H1");
  const images = pages.reduce((a, p) => a + p.images, 0), noAlt = pages.reduce((a, p) => a + p.noAlt, 0);
  rule({ id: "alt", category: "Halaman", max: 4, month: 2, owner: "tim", title: "Gambar tanpa deskripsi (alt text)", why: "Alt text membantu muncul di Google Images.", fix: "Isi alt text yang menjelaskan isi foto.", detail: `${noAlt} dari ${images} gambar` }, images ? noAlt / images : 0, "Gambar punya alt text");
  const wrongLang = !!homePage.lang && !/^id/i.test(homePage.lang) && /\b(dan|yang|untuk|dengan|kami)\b/i.test(textBlocks.flat().join(" "));
  rule({ id: "lang", category: "Halaman", max: 3, month: 1, owner: "developer", title: "Bahasa website diset salah", why: "Konten berbahasa Indonesia tetapi ditandai bahasa lain.", fix: 'Ubah bahasa situs ke Indonesia (lang="id").', detail: `Sekarang: ${homePage.lang}` }, wrongLang ? 1 : 0, "Penanda bahasa sesuai");

  // Konten (20)
  const content = pages.filter((p) => !/privacy|kebijakan|terms|syarat/i.test(p.url));
  const thin = content.filter((p) => p.words < 250);
  rule({ id: "thin", category: "Konten", max: 12, month: 2, owner: "tim", title: "Halaman dengan isi terlalu sedikit", why: "Di luar menu dan footer hampir tidak ada teks, jadi Google tidak tahu harus menampilkan halaman ini untuk pencarian apa.", fix: "Tambahkan 300–600 kata: penjelasan layanan, harga atau kisaran, jadwal, FAQ, dan tombol WhatsApp.", detail: `${thin.length} dari ${content.length} halaman di bawah 250 kata`, pages: where(thin) }, thin.length / (content.length || 1), "Isi halaman cukup");
  const junk = fetched.filter((r) => /\/(hello-world|sample-page|contoh-halaman)\/?$/i.test(r.url) || /lorem ipsum dolor/i.test(r.body));
  rule({ id: "junk", category: "Konten", max: 2, month: 1, owner: "developer", title: "Ada halaman bawaan atau teks contoh yang masih tayang", why: "Terlihat tidak terurus dan menurunkan kualitas website di mata Google.", fix: "Hapus halaman contoh.", pages: junk.slice(0, 6).map((r) => path(r.url)) }, junk.length ? 1 : 0, "Tidak ada halaman contoh");
  const age = lastUpdate ? Math.floor((Date.now() - Date.parse(lastUpdate)) / 86400000) : null;
  rule({ id: "fresh", category: "Konten", max: 6, month: 3, owner: "klien", title: "Website lama tidak diperbarui", why: "Website yang aktif lebih sering dikunjungi Google dan dipercaya pelanggan.", fix: "Terbitkan artikel atau pembaruan minimal 2 kali sebulan.", detail: lastUpdate ? `Pembaruan terakhir menurut sitemap: ${lastUpdate}` : "Tanggal pembaruan tidak diketahui" }, age === null ? 0.5 : age > 365 ? 1 : age > 120 ? 0.5 : 0, "Website masih diperbarui");

  // Lokal & konversi (15)
  const wa = /wa\.me\/|api\.whatsapp\.com|href=["']tel:/i.test(all);
  rule({ id: "contact", category: "Lokal & Konversi", max: 4, month: 1, owner: "developer", title: "Tidak ada tombol WhatsApp atau telepon", why: "Pengunjung tidak bisa langsung menghubungi.", fix: "Pasang tombol WhatsApp yang selalu terlihat." }, wa ? 0 : 1, "Ada tombol WhatsApp atau telepon");
  const tracked = /googletagmanager\.com\/(gtag|gtm)|\bG-[A-Z0-9]{8,}\b|\bGTM-[A-Z0-9]{5,}\b|google-analytics\.com/i.test(home.body);
  rule({ id: "analytics", category: "Lokal & Konversi", max: 4, month: 1, owner: "developer", title: "Tidak terdeteksi Google Analytics", why: "Tanpa data, tidak diketahui berapa pengunjung dan dari mana.", fix: "Pasang Google Analytics 4 dan Search Console." }, tracked ? 0 : 1, "Analytics terpasang");
  rule({ id: "schema", category: "Lokal & Konversi", max: 4, month: 2, owner: "developer", title: "Belum ada data bisnis lokal (LocalBusiness schema)", why: "Membantu Google memahami alamat, jam buka, dan nomor telepon.", fix: "Tambahkan schema LocalBusiness untuk setiap cabang." }, /"@type"\s*:\s*\[?\s*"[^"]*(LocalBusiness|Store|Restaurant|Organization",\s*"Place|School|Dentist|Clinic)/i.test(all) ? 0 : 1, "Data bisnis lokal tersedia");
  rule({ id: "map", category: "Lokal & Konversi", max: 3, month: 2, owner: "developer", title: "Tidak ada peta Google di website", why: "Pelanggan lokal ingin tahu lokasinya dengan cepat.", fix: "Sematkan Google Maps di halaman lokasi atau kontak." }, /google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(all) ? 0 : 1, "Ada peta atau link Google Maps");

  const names = ["Teknis", "Halaman", "Konten", "Lokal & Konversi"];
  const categories = names.map((name) => ({ name, max: max[name] ?? 0, score: Math.round((max[name] ?? 0) - findings.filter((f) => f.category === name).reduce((a, f) => a + f.lost, 0)) }));
  findings.sort((a, b) => a.month - b.month || b.lost - a.lost);

  const generator = [...home.body.matchAll(/<meta\b[^>]*name=["']generator["'][^>]*>/gi)].map((m) => attr(m[0], "content").split(";")[0]);
  return {
    domain: host, url: home.url, checkedAt: new Date().toISOString(),
    score: categories.reduce((a, c) => a + c.score, 0),
    categories, findings, passed, pages,
    facts: [
      { label: "Halaman diperiksa", value: String(pages.length) },
      { label: "Halaman di sitemap", value: String(listed.length) },
      { label: "Platform", value: generator.join(", ") || "Tidak diketahui" },
      { label: "Rata-rata respons", value: `${(avg / 1000).toFixed(1)} detik` },
      { label: "Pembaruan terakhir", value: lastUpdate || "Tidak diketahui" },
    ],
  };
}
