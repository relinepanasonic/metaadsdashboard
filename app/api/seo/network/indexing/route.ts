import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { SEARCH_CONSOLE_CONFIGURED, SEARCH_CONSOLE_SA_EMAIL, inspectUrl, indexState, listSitemaps, resolveProperty } from "@/lib/services/searchConsole";

export const maxDuration = 60;

function adminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function requireStaff() {
  const me = await getCurrentUser();
  return me && me.role !== "client" ? me : null;
}

// The pages worth checking on a network site: its homepage and every published article.
// Article URLs on these sites are /artikel/<slug> (no trailing slash; a trailing slash redirects).
const homeUrl = (domain: string) => `https://${domain}/`;
const articleUrl = (domain: string, slug: string) => `https://${domain}/artikel/${slug}`;

// GET: cached indexing status of every network site (instant; no Google calls).
export async function GET() {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });

  const [sites, arts, links, gsc, status] = await Promise.all([
    db.from("network_sites").select("*").order("domain", { ascending: true }),
    db.from("network_articles").select("id,site_id,slug,title,published_at").eq("status", "published").order("published_at", { ascending: false }).limit(3000),
    db.from("network_backlinks").select("article_id"),
    db.from("network_gsc_sites").select("*"),
    db.from("network_index_status").select("*"),
  ]);
  if (sites.error) return NextResponse.json({ ok: false, error: sites.error.message }, { status: 500 });
  // The tables come from migration 0042. Until it runs, say so instead of showing an empty page.
  const missing = [gsc.error, status.error].find((e) => e && /network_gsc_sites|network_index_status|schema cache|does not exist/i.test(e.message));
  if (missing) return NextResponse.json({ ok: false, needsMigration: true, error: "Run migration 0042_network_index_status.sql in the Supabase SQL Editor first." }, { status: 400 });

  const linkedArticle = new Set((links.data ?? []).map((l) => l.article_id as string));
  const gscBySite = new Map((gsc.data ?? []).map((g) => [g.site_id as string, g]));
  const statusByKey = new Map((status.data ?? []).map((s) => [`${s.site_id}|${s.url}`, s]));

  const out = (sites.data ?? []).filter((s) => (s as { kind?: string }).kind !== "client").map((s) => {
    const pages = [
      { url: homeUrl(s.domain), kind: "home" as const, title: "Homepage", clientLink: false },
      ...(arts.data ?? []).filter((a) => a.site_id === s.id).map((a) => ({ url: articleUrl(s.domain, a.slug), kind: "article" as const, title: a.title as string, clientLink: linkedArticle.has(a.id as string) })),
    ].map((p) => {
      const st = statusByKey.get(`${s.id}|${p.url}`);
      return { ...p, state: (st?.state as string) ?? "unchecked", coverage: (st?.coverage_state as string | null) ?? null, lastCrawl: (st?.last_crawl_at as string | null) ?? null, checkedAt: (st?.checked_at as string | null) ?? null, error: (st?.error as string | null) ?? null };
    });
    const g = gscBySite.get(s.id);
    return {
      id: s.id as string,
      domain: s.domain as string,
      brand: s.brand_name as string,
      isActive: Boolean(s.is_active),
      gsc: g
        ? { property: g.property as string | null, access: Boolean(g.has_access), error: g.error as string | null, sitemapSubmitted: Boolean(g.sitemap_submitted), sitemapLastRead: g.sitemap_last_read as string | null, sitemapUrls: g.sitemap_urls as number | null, sitemapErrors: g.sitemap_errors as number | null, checkedAt: g.checked_at as string }
        : null,
      pages,
    };
  });
  return NextResponse.json({ ok: true, configured: SEARCH_CONSOLE_CONFIGURED, serviceAccount: SEARCH_CONSOLE_SA_EMAIL, sites: out });
}

// POST { siteId, limit? }: ask Google about the next pages of one site and cache the answers.
// Order: pages that carry a client link first, then the homepage, then pages never checked, then the oldest checks.
export async function POST(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!SEARCH_CONSOLE_CONFIGURED) return NextResponse.json({ ok: false, error: "Search Console service account is not configured on the server." }, { status: 400 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as { siteId?: string; limit?: number };
  if (!body.siteId) return NextResponse.json({ ok: false, error: "Missing siteId" }, { status: 400 });
  const limit = Math.min(Math.max(Number(body.limit) || 25, 1), 40);

  const { data: site } = await db.from("network_sites").select("id,domain").eq("id", body.siteId).maybeSingle();
  if (!site) return NextResponse.json({ ok: false, error: "Site not found" }, { status: 404 });
  const domain = site.domain as string;

  // 1) Can the service account see this property?
  const property = await resolveProperty(domain);
  if (!property) {
    await db.from("network_gsc_sites").upsert({ site_id: site.id, property: null, has_access: false, error: "Service account has no access to this property yet", sitemap_submitted: false, checked_at: new Date().toISOString() });
    return NextResponse.json({ ok: true, access: false, checked: 0, remaining: 0 });
  }

  // 2) The sitemap Google has on file.
  let sm = { submitted: false, lastRead: null as string | null, urls: null as number | null, errors: null as number | null };
  try {
    const list = (await listSitemaps(property)).filter((s) => s.path.includes(domain));
    if (list.length) sm = { submitted: true, lastRead: list.map((s) => s.lastDownloaded).filter(Boolean).sort().pop() ?? null, urls: list.reduce((a, s) => a + (s.urls ?? 0), 0) || null, errors: list.reduce((a, s) => a + s.errors, 0) };
  } catch {
    // sitemap info is a bonus; indexing checks still run
  }
  await db.from("network_gsc_sites").upsert({ site_id: site.id, property, has_access: true, error: null, sitemap_submitted: sm.submitted, sitemap_last_read: sm.lastRead, sitemap_urls: sm.urls, sitemap_errors: sm.errors, checked_at: new Date().toISOString() });

  // 3) Which pages to inspect.
  const [{ data: arts }, { data: links }, { data: done }] = await Promise.all([
    db.from("network_articles").select("id,slug").eq("site_id", site.id).eq("status", "published"),
    db.from("network_backlinks").select("article_id").eq("site_id", site.id),
    db.from("network_index_status").select("url,checked_at,state").eq("site_id", site.id),
  ]);
  const linked = new Set((links ?? []).map((l) => l.article_id as string));
  const checkedAt = new Map((done ?? []).map((d) => [d.url as string, { at: Date.parse(d.checked_at as string) || 0, state: d.state as string }]));
  const all = [{ url: homeUrl(domain), kind: "home", client: false }, ...(arts ?? []).map((a) => ({ url: articleUrl(domain, a.slug as string), kind: "article", client: linked.has(a.id as string) }))];
  // Already-indexed pages rarely change: re-check them last.
  const weight = (p: { url: string; kind: string; client: boolean }) => {
    const c = checkedAt.get(p.url);
    const stale = c ? (c.state === "indexed" ? 2e15 : 1e15) + c.at : 0; // never checked = first
    return (p.client ? 0 : p.kind === "home" ? 1 : 2) * 1e16 + stale;
  };
  const queue = [...all].sort((a, b) => weight(a) - weight(b));
  const batch = queue.slice(0, limit);

  // 4) Ask Google, a few at a time.
  let accessLost = false;
  const rows: Record<string, unknown>[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (next < batch.length && !accessLost) {
      const p = batch[next++];
      try {
        const r = await inspectUrl(property, p.url);
        rows.push({ site_id: site.id, url: p.url, kind: p.kind, state: indexState(r), coverage_state: r.coverageState, verdict: r.verdict, last_crawl_at: r.lastCrawlTime, google_canonical: r.googleCanonical, error: null, checked_at: new Date().toISOString() });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/ 403/.test(msg) && /permission|access|not.*enabled|disabled/i.test(msg)) accessLost = true;
        rows.push({ site_id: site.id, url: p.url, kind: p.kind, state: "error", coverage_state: null, verdict: null, last_crawl_at: null, google_canonical: null, error: msg.slice(0, 280), checked_at: new Date().toISOString() });
      }
    }
  }));
  if (rows.length) await db.from("network_index_status").upsert(rows, { onConflict: "site_id,url" });

  const errors = rows.filter((r) => r.state === "error");
  return NextResponse.json({
    ok: true,
    access: true,
    property,
    checked: rows.length,
    remaining: all.filter((p) => !checkedAt.has(p.url) && !rows.some((r) => r.url === p.url)).length, // pages Google has not been asked about yet
    firstError: errors[0]?.error ?? null,
  });
}
