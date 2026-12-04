import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { getClientScope } from "@/lib/auth/scope";
import { resolveGscTarget } from "@/lib/services/siteResolve";
import { fetchKeywordDaily, fetchKeywordPages } from "@/lib/services/searchConsole";

export const maxDuration = 60;

const MAX_FOCUS = 30;
const isoDaysAgo = (days: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - days); return d.toISOString().slice(0, 10); };
const normUrl = (u: string) => u.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");

interface Row { date: string; clicks: number; impressions: number; position: number }

// Impression-weighted average position over a set of daily rows (how Search Console averages).
function avgPos(rows: Row[]): number | null {
  const imp = rows.reduce((s, r) => s + r.impressions, 0);
  if (!imp) return null;
  return Math.round((rows.reduce((s, r) => s + r.position * r.impressions, 0) / imp) * 10) / 10;
}

// Run async jobs a few at a time so Search Console does not rate-limit us.
async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

// Live Search Console positions for every focus keyword of one site.
export async function GET(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
  const siteId = req.nextUrl.searchParams.get("siteId");
  if (!siteId) return NextResponse.json({ ok: false, error: "Missing ?siteId=" }, { status: 400 });
  if (me.role === "client" && !(await getClientScope(me)).siteIds.includes(siteId)) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });

  const { data: kws, error } = await db.from("saved_keywords").select("id,keyword,volume,target_url,focused_at").eq("site_id", siteId).eq("focus", true).order("focused_at", { ascending: true });
  if (error) {
    const missing = /focus|target_url|focused_at/i.test(error.message);
    return NextResponse.json({ ok: false, error: missing ? "Run migration 0041_focus_keywords.sql in Supabase first." : error.message, needsMigration: missing }, { status: missing ? 400 : 500 });
  }

  // The same keyword can be saved from several sources: track it once.
  const seen = new Set<string>();
  const focus = (kws ?? []).filter((k) => { const n = String(k.keyword).toLowerCase().trim(); if (seen.has(n)) return false; seen.add(n); return true; }).slice(0, MAX_FOCUS);
  if (!focus.length) return NextResponse.json({ ok: true, keywords: [], range: null });

  const target = await resolveGscTarget(siteId);
  if (!target) return NextResponse.json({ ok: false, error: "Search Console is not connected for this site, so rankings cannot be read." }, { status: 400 });

  // Search Console data lags 2-3 days. 90 days of history, newest day = 3 days ago.
  const end = isoDaysAgo(3), start = isoDaysAgo(92), start28 = isoDaysAgo(30);
  const day = (n: number) => isoDaysAgo(3 + n);

  try {
    const keywords = await pool(focus, 4, async (k) => {
      const [series, pages] = await Promise.all([
        fetchKeywordDaily(target.siteUrl, start, end, k.keyword, target.pathPrefix),
        fetchKeywordPages(target.siteUrl, start28, end, k.keyword, target.pathPrefix, 5),
      ]);
      const last7 = series.filter((r) => r.date > day(7));
      const prev7 = series.filter((r) => r.date <= day(7) && r.date > day(14));
      const last28 = series.filter((r) => r.date >= start28);
      const position = avgPos(last7) ?? avgPos(last28);
      const prevPosition = avgPos(prev7);
      const shown = series.filter((r) => r.impressions > 0);
      const best = shown.length ? Math.min(...shown.map((r) => r.position)) : null;
      const clicks28 = last28.reduce((s, r) => s + r.clicks, 0), impressions28 = last28.reduce((s, r) => s + r.impressions, 0);
      const topPage = pages[0]?.key ?? null;
      return {
        id: k.id as string,
        keyword: k.keyword as string,
        volume: (k.volume as number | null) ?? null,
        targetUrl: (k.target_url as string | null) ?? null,
        focusedAt: (k.focused_at as string | null) ?? null,
        position,
        positionBasis: avgPos(last7) != null ? "7d" : last28.length ? "28d" : null,
        prevPosition,
        change: position != null && prevPosition != null ? Math.round((prevPosition - position) * 10) / 10 : null, // positive = moved up
        best: best != null ? Math.round(best * 10) / 10 : null,
        clicks28: Math.round(clicks28),
        impressions28: Math.round(impressions28),
        lastSeen: shown.length ? shown[shown.length - 1].date : null,
        topPage,
        targetMatch: k.target_url && topPage ? normUrl(String(k.target_url)) === normUrl(topPage) : null,
        pages: pages.slice(0, 3).map((p) => ({ url: p.key, impressions: Math.round(p.impressions), clicks: Math.round(p.clicks), position: Math.round(p.position * 10) / 10 })),
        series: series.map((r) => ({ date: r.date, position: Math.round(r.position * 10) / 10, impressions: Math.round(r.impressions), clicks: Math.round(r.clicks) })),
      };
    });
    return NextResponse.json({ ok: true, keywords, range: { start, end }, truncated: (kws ?? []).length > focus.length && focus.length === MAX_FOCUS });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
