import { aiComplete, parseJsonAnswer } from "./ai";
import { SEARCH_CONSOLE_CONFIGURED, SEARCH_CONSOLE_SA_EMAIL, resolveProperty } from "./searchConsole";

// "Type the website address and we work out the rest." Reads the public website, its DNS and our own
// Search Console access, then suggests the client brief. Nothing here writes to the database.

export interface Suggestion {
  brand: string;
  tagline: string;
  services: string;
  audience: string;
  voice: string;
  avoid: string;
  categories: string[];
  ctaLabel: string;
  language: "id" | "en";
}

export interface WebsiteScan {
  domain: string; // bare, no www
  url: string; // where the website actually answered
  reachable: boolean;
  problem?: string;
  title: string;
  description: string;
  language: "id" | "en";
  themeColor: string | null;
  logo: string | null;
  platform: string;
  dns: { provider: string; nameservers: string[]; help: string };
  sitemap: { found: boolean; url: string; pages: number };
  robotsOk: boolean;
  hasBlog: boolean;
  whatsapp: string | null;
  email: string | null;
  gsc: { configured: boolean; access: boolean; property: string | null; serviceAccount: string };
  suggestion: Suggestion;
  aiUsed: boolean;
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// "https://www.Client.com/about?x=1" -> "client.com"
export function bareDomain(input: string): string {
  return input.trim().toLowerCase().replace(/^sc-domain:/, "").replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\./, "");
}
export const looksLikeDomain = (d: string) => /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(d);

async function get(url: string, ms = 12000): Promise<{ status: number; text: string; headers: Headers; finalUrl: string } | null> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "id,en;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(ms), cache: "no-store" });
    return { status: r.status, text: (await r.text()).slice(0, 600_000), headers: r.headers, finalUrl: r.url };
  } catch {
    return null;
  }
}

const strip = (h: string) => h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const meta = (h: string, name: string) =>
  (new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']*)["']`, "i").exec(h) || new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${name}["']`, "i").exec(h) || [])[1] || "";

const PROVIDERS: [RegExp, string, string][] = [
  [/cloudflare\.com/, "Cloudflare", "Cloudflare → choose the domain → DNS → Records → Add record"],
  [/dns-parking\.com|hostinger/, "Hostinger", "Hostinger hPanel → Domains → the domain → DNS / Nameservers → DNS records"],
  [/rumahweb/, "Rumahweb", "Rumahweb client area → Domains → Manage DNS"],
  [/domaincontrol\.com/, "GoDaddy", "GoDaddy → My Products → the domain → DNS → Add"],
  [/namecheap|registrar-servers/, "Namecheap", "Namecheap → Domain List → Manage → Advanced DNS → Add new record"],
  [/vercel-dns/, "Vercel", "Vercel → Domains → the domain → DNS records"],
  [/netlify/, "Netlify", "Netlify → Domains → the domain → DNS records"],
  [/awsdns/, "Amazon Route 53", "AWS Route 53 → Hosted zones → the domain → Create record"],
  [/googledomains|squarespace/, "Google Domains / Squarespace", "Squarespace Domains → the domain → DNS settings"],
  [/idwebhost|niagahoster|dewaweb|qwords|exabytes|biznetgio/, "Indonesian hosting", "the hosting client area → Domains → DNS / Zone editor"],
];

async function nameservers(domain: string): Promise<string[]> {
  try {
    const j = (await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=NS`, { cache: "no-store", signal: AbortSignal.timeout(6000) }).then((r) => r.json())) as { Answer?: { type: number; data: string }[] };
    return (j.Answer ?? []).filter((a) => a.type === 2).map((a) => a.data.replace(/\.$/, "").toLowerCase());
  } catch {
    return [];
  }
}

function detectPlatform(html: string, headers: Headers): string {
  const h = html.toLowerCase();
  const server = (headers.get("server") || "").toLowerCase();
  if (/wp-content|wp-includes|wp-json/.test(h)) return "WordPress";
  if (/cdn\.shopify\.com|shopify\.theme|x-shopify/i.test(h) || headers.get("x-shopid")) return "Shopify";
  if (/static\.wixstatic\.com|wix\.com/.test(h) || headers.get("x-wix-request-id")) return "Wix";
  if (/webflow/.test(h)) return "Webflow";
  if (/squarespace/.test(h)) return "Squarespace";
  if (/_next\/static/.test(h)) return "Next.js (custom code)";
  if (/blogspot|blogger\.com/.test(h)) return "Blogger";
  if (/hostinger|zyro|horizons/.test(h) || server === "hcdn") return "Hostinger (website builder or hosting)";
  if (server.includes("cloudflare")) return "Behind Cloudflare";
  return "Custom or unknown";
}

function heuristicSuggestion(domain: string, title: string, description: string, lang: "id" | "en"): Suggestion {
  const brand = (title.split(/[|\-–—:]/)[0] || domain.split(".")[0]).trim().slice(0, 60) || domain;
  return {
    brand, tagline: "", services: description.slice(0, 220), audience: "", voice: lang === "en" ? "Clear, friendly and practical" : "Jelas, ramah dan praktis", avoid: "",
    categories: lang === "en" ? ["Guides", "Tips", "News"] : ["Panduan", "Tips", "Berita"], ctaLabel: lang === "en" ? "Contact us" : "Hubungi kami", language: lang,
  };
}

async function suggest(domain: string, title: string, description: string, text: string, lang: "id" | "en"): Promise<{ s: Suggestion; ai: boolean }> {
  const fallback = heuristicSuggestion(domain, title, description, lang);
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENROUTER_API_KEY && !process.env.DASHSCOPE_API_KEY) return { s: fallback, ai: false };
  try {
    const a = await aiComplete({
      system: `You read a company website and write a short brief for the team that will write its blog. Use ONLY what the page says; if something is not stated, leave that field empty. Never invent facts, numbers, awards or customers. Write in ${lang === "en" ? "English" : "Bahasa Indonesia"}. Answer with one JSON object and nothing else.`,
      user: `Website: ${domain}\nTitle: ${title}\nDescription: ${description}\n\nPage text:\n${text.slice(0, 5000)}\n\nReturn JSON with these keys:\n{"brand": "company name only", "tagline": "one line, under 80 characters, for the blog headline", "services": "what they sell or do, 1-2 sentences", "audience": "who buys from them, 1 sentence", "voice": "tone that fits this business, a few words", "avoid": "claims a careful editor should avoid for this kind of business (for example prices, certifications, health or accuracy claims), a short list", "categories": ["3 to 5 blog categories that fit the business"], "ctaLabel": "short button text"}`,
      maxTokens: 900,
      claudeModel: "claude-haiku-4-5-20251001",
      adaptiveThinking: false,
    });
    const j = parseJsonAnswer<Partial<Suggestion>>(a.text);
    const cats = Array.isArray(j.categories) ? j.categories.map((c) => String(c).trim()).filter(Boolean).slice(0, 6) : [];
    return {
      s: {
        brand: (j.brand || fallback.brand).toString().slice(0, 60), tagline: (j.tagline || "").toString().slice(0, 100), services: (j.services || fallback.services).toString(),
        audience: (j.audience || "").toString(), voice: (j.voice || fallback.voice).toString(), avoid: (j.avoid || "").toString(), categories: cats.length ? cats : fallback.categories,
        ctaLabel: (j.ctaLabel || fallback.ctaLabel).toString().slice(0, 40), language: lang,
      },
      ai: true,
    };
  } catch {
    return { s: fallback, ai: false };
  }
}

export async function scanWebsite(input: string): Promise<WebsiteScan> {
  const domain = bareDomain(input);
  const empty = (problem: string): WebsiteScan => ({
    domain, url: `https://${domain}`, reachable: false, problem, title: "", description: "", language: "id", themeColor: null, logo: null, platform: "Unknown",
    dns: { provider: "Unknown", nameservers: [], help: "your domain provider's DNS settings" }, sitemap: { found: false, url: `https://${domain}/sitemap.xml`, pages: 0 }, robotsOk: false, hasBlog: false,
    whatsapp: null, email: null, gsc: { configured: SEARCH_CONSOLE_CONFIGURED, access: false, property: null, serviceAccount: SEARCH_CONSOLE_SA_EMAIL },
    suggestion: heuristicSuggestion(domain, "", "", "id"), aiUsed: false,
  });
  if (!looksLikeDomain(domain)) return empty("That does not look like a website address. Example: client.com");

  const [home, robots, sm, blog, ns, property] = await Promise.all([
    get(`https://${domain}/`),
    get(`https://${domain}/robots.txt`, 8000),
    get(`https://${domain}/sitemap.xml`, 8000),
    get(`https://${domain}/blog/`, 8000),
    nameservers(domain),
    SEARCH_CONSOLE_CONFIGURED ? resolveProperty(domain).catch(() => null) : Promise.resolve(null),
  ]);

  const provider = PROVIDERS.find(([re]) => ns.some((n) => re.test(n)));
  const dns = { provider: provider?.[1] ?? (ns[0] ? `Custom (${ns[0]})` : "Unknown"), nameservers: ns, help: provider?.[2] ?? "your domain provider's DNS settings (look for DNS records)" };
  const gsc = { configured: SEARCH_CONSOLE_CONFIGURED, access: Boolean(property), property, serviceAccount: SEARCH_CONSOLE_SA_EMAIL };
  const sitemapPages = sm && sm.status === 200 ? (sm.text.match(/<loc>/g) || []).length : 0;

  if (!home || home.status >= 400) {
    const w = await get(`http://${domain}/`, 8000);
    const base = empty(home ? `The website answered with an error (${home.status}).` : w ? "The website only answers without https, which Google does not like." : "We could not open this website. Check the address, or the site may be down.");
    return { ...base, dns, gsc, reachable: false };
  }

  const html = home.text;
  const title = strip((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || "").slice(0, 160);
  const description = (meta(html, "description") || meta(html, "og:description")).slice(0, 300);
  const langAttr = (/<html[^>]+lang=["']([a-z-]+)/i.exec(html) || [])[1]?.toLowerCase() ?? "";
  const language: "id" | "en" = langAttr.startsWith("en") ? "en" : "id";
  const wa = /https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send|wa\.link)[^"'\s<>]*/i.exec(html)?.[0] ?? null;
  const mail = /mailto:([^"'?\s<>]+)/i.exec(html)?.[1] ?? null;
  const logoRaw = meta(html, "og:image") || (/<link[^>]+rel=["'][^"']*(?:apple-touch-icon|icon)[^"']*["'][^>]+href=["']([^"']+)["']/i.exec(html) || [])[1] || "";
  let logo: string | null = null;
  try { logo = logoRaw ? new URL(logoRaw, home.finalUrl).toString() : null; } catch { logo = null; }
  const theme = meta(html, "theme-color");
  const text = strip(html);
  const { s, ai } = await suggest(domain, title, description, text, language);

  return {
    domain, url: home.finalUrl, reachable: true, title, description, language, themeColor: /^#[0-9a-f]{6}$/i.test(theme) ? theme : null, logo,
    platform: detectPlatform(html, home.headers), dns,
    sitemap: { found: sitemapPages > 0, url: `https://${domain}/sitemap.xml`, pages: sitemapPages },
    robotsOk: Boolean(robots && robots.status === 200 && !/^\s*disallow:\s*\/\s*$/im.test(robots.text.split(/user-agent:\s*/i).find((b) => /^\*/.test(b)) ?? "")),
    hasBlog: Boolean(blog && blog.status === 200 && blog.text.length > 3000),
    whatsapp: wa, email: mail, gsc, suggestion: s, aiUsed: ai,
  };
}
