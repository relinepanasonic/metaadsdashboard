import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { SEARCH_CONSOLE_CONFIGURED, fetchByDimension, inspectUrl, indexState, resolveProperty } from "@/lib/services/searchConsole";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const DAY = 86_400_000;
const norm = (u: string) => u.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");

async function loadSite(siteId: string) {
  const { data: site } = await db!.from("search_console_sites").select("domain,site_url,publish_cadence_per_week").eq("id", siteId).maybeSingle();
  if (!site) return null;
  const { data: rows, error } = await db!
    .from("saved_keywords")
    .select("id,keyword,draft_title,published_at,published_url")
    .eq("site_id", siteId)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return { site, rows: rows ?? [] };
}

async function property(site: { domain: string; site_url: string | null }) {
  if (!SEARCH_CONSOLE_CONFIGURED) return null;
  return site.site_url || (await resolveProperty(String(site.domain).split("/")[0]));
}

// The published articles of one website, with what Google Search shows for each (last 90 days).
export async function GET(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const siteId = req.nextUrl.searchParams.get("siteId");
  if (!db || !siteId) return NextResponse.json({ ok: false, error: "Missing website" }, { status: 400 });
  try {
    const found = await loadSite(siteId);
    if (!found) return NextResponse.json({ ok: false, error: "Website not found" }, { status: 404 });
    let google: Map<string, { clicks: number; impressions: number; position: number }> | null = null;
    let googleError = "";
    const prop = await property(found.site);
    if (prop) {
      try {
        const day = (t: number) => new Date(t).toISOString().slice(0, 10);
        const pages = await fetchByDimension(prop, day(Date.now() - 90 * DAY), day(Date.now()), "page", 1000);
        google = new Map(pages.map((p) => [norm(p.key), p]));
      } catch (e) {
        googleError = e instanceof Error ? e.message : String(e);
      }
    }
    return NextResponse.json({
      ok: true,
      cadence: Number(found.site.publish_cadence_per_week) || 0,
      google: Boolean(google),
      googleError,
      articles: found.rows.map((r) => {
        const g = google && r.published_url ? google.get(norm(r.published_url)) : undefined;
        return {
          id: r.id,
          title: r.draft_title || r.keyword,
          publishedAt: r.published_at,
          url: r.published_url,
          clicks: google ? g?.clicks ?? 0 : null,
          impressions: google ? g?.impressions ?? 0 : null,
          position: g?.position ?? null,
        };
      }),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

// Asks Google, article by article, whether each of the newest ones is in its index.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const { siteId } = (await req.json().catch(() => ({}))) as { siteId?: string };
  if (!db || !siteId) return NextResponse.json({ ok: false, error: "Missing website" }, { status: 400 });
  try {
    const found = await loadSite(siteId);
    const prop = found ? await property(found.site) : null;
    if (!found || !prop) return NextResponse.json({ ok: false, error: "Connect Search Console for this website first (Setup → Search Console)." }, { status: 400 });
    const todo = found.rows.filter((r) => r.published_url).slice(0, 30);
    const states: Record<string, string> = {};
    let firstError = "";
    for (let i = 0; i < todo.length; i += 5) {
      await Promise.all(
        todo.slice(i, i + 5).map(async (r) => {
          try {
            states[r.id as string] = indexState(await inspectUrl(prop, r.published_url as string));
          } catch (e) {
            firstError ||= e instanceof Error ? e.message : String(e);
          }
        })
      );
    }
    if (!Object.keys(states).length && firstError) return NextResponse.json({ ok: false, error: firstError }, { status: 502 });
    return NextResponse.json({ ok: true, states });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
