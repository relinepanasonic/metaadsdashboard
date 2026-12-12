// Reads a website's sitemap (one level of sitemap index) and returns its page URLs.
async function get(url: string): Promise<string> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0 (compatible; SiteReader/1.0)" }, redirect: "follow" });
    return r.ok ? await r.text() : "";
  } catch { return ""; }
}
const locs = (xml: string) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));

export async function fetchSitePages(domain: string, max = 400): Promise<string[]> {
  const host = domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  let xml = await get(`https://${host}/sitemap.xml`);
  if (!xml) xml = await get(`https://www.${host}/sitemap.xml`);
  if (!xml) return [];
  let urls = locs(xml);
  if (/<sitemapindex/i.test(xml)) {
    const subs = urls.filter((u) => /\.xml(\?|$)/i.test(u)).slice(0, 8);
    const parts = await Promise.all(subs.map(get));
    urls = parts.flatMap(locs);
  }
  const seen = new Set<string>();
  const pages = urls.filter((u) => /^https?:\/\//i.test(u) && !/\.(xml|jpg|jpeg|png|webp|gif|pdf)(\?|$)/i.test(u) && !seen.has(u) && seen.add(u));
  // Short paths first: they are usually the main category and product pages.
  return pages.sort((a, b) => a.length - b.length).slice(0, max);
}
