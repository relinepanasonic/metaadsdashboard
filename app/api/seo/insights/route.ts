import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { getClientScope } from "@/lib/auth/scope";
import { fetchByDimension, fetchTopQueries } from "@/lib/services/searchConsole";
import { resolveGscTarget } from "@/lib/services/siteResolve";
import { DATAFORSEO_CONFIGURED, fetchGoogleTrends } from "@/lib/services/dataforseo";

export const maxDuration = 60;

const isoDaysAgo = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString().slice(0, 10); };
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

// ?op=breakdown  organic pages / devices / countries / queries (any user with access to the site)
// ?op=compare    organic vs Google Ads for the site's brand (staff only)
// ?op=trends     Google Trends interest + related queries via DataForSEO (staff only; paid lookup)
export async function GET(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
  const sp = req.nextUrl.searchParams;
  const op = sp.get("op") ?? "breakdown";
  const siteId = sp.get("siteId");
  if (!siteId) return NextResponse.json({ ok: false, error: "Missing ?siteId=" }, { status: 400 });
  if (me.role === "client") {
    if (op !== "breakdown" || !(await getClientScope(me)).siteIds.includes(siteId)) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }
  const target = await resolveGscTarget(siteId);
  if (!target) return NextResponse.json({ ok: false, error: "Search Console is not connected for this site." }, { status: 400 });

  try {
    const start = isoDaysAgo(90), end = isoDaysAgo(3);

    if (op === "breakdown") {
      const [pages, devices, countries, queries] = await Promise.all([
        fetchByDimension(target.siteUrl, start, end, "page", 10, target.pathPrefix),
        fetchByDimension(target.siteUrl, start, end, "device", 5, target.pathPrefix),
        fetchByDimension(target.siteUrl, start, end, "country", 8, target.pathPrefix),
        fetchByDimension(target.siteUrl, start, end, "query", 1000, target.pathPrefix),
      ]);
      // Where the queries sit: position buckets, counted by query.
      const bucket = (p: number) => (p <= 3 ? "1-3" : p <= 10 ? "4-10" : p <= 20 ? "11-20" : "21+");
      const buckets = ["1-3", "4-10", "11-20", "21+"].map((b) => ({ bucket: b, queries: 0, clicks: 0, impressions: 0 }));
      for (const q of queries) { const r = buckets.find((x) => x.bucket === bucket(q.position))!; r.queries++; r.clicks += q.clicks; r.impressions += q.impressions; }
      // "Almost there": ranking 4-20 with real impressions, the cheapest wins.
      const almost = queries.filter((q) => q.position > 3 && q.position <= 20 && q.impressions >= 5).sort((a, b) => b.impressions - a.impressions).slice(0, 10);
      return NextResponse.json({ ok: true, pages, devices, countries, topQueries: queries.slice(0, 10), buckets, almost, totalQueries: queries.length });
    }

    if (op === "compare") {
      const { data: site } = await db.from("search_console_sites").select("client_id,parent_site_id").eq("id", siteId).maybeSingle();
      let clientId = site?.client_id as string | null | undefined;
      if (!clientId && site?.parent_site_id) {
        clientId = (await db.from("search_console_sites").select("client_id").eq("id", site.parent_site_id).maybeSingle()).data?.client_id;
      }
      const { data: client } = clientId ? await db.from("clients").select("name,google_ads_account_id").eq("id", clientId).maybeSingle() : { data: null };
      const customerId = String(client?.google_ads_account_id ?? "").replace(/[^0-9]/g, "");
      if (!customerId) return NextResponse.json({ ok: true, connected: false, reason: "No Google Ads account is linked to this website's brand. Add the account ID on the Clients page." });

      const { data: acct } = await db.from("google_ads_accounts").select("currency,last_synced_at,first_data_date").eq("customer_id", customerId).maybeSingle();
      if (!acct) return NextResponse.json({ ok: true, connected: false, reason: "The Google Ads account is linked but has not synced yet. Open Google Ads and press Sync now." });

      const since = isoDaysAgo(400);
      const rows: { date: string; impressions: number; clicks: number; cost: number; conversions: number; conv_value: number }[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from("google_ads_campaign_daily").select("date,impressions,clicks,cost,conversions,conv_value").eq("customer_id", customerId).gte("date", since).order("date").range(from, from + 999);
        if (error) throw new Error(error.message);
        rows.push(...((data ?? []) as typeof rows));
        if (!data || data.length < 1000) break;
      }
      const m = new Map<string, { impressions: number; clicks: number; cost: number; conversions: number; convValue: number }>();
      for (const r of rows) {
        const k = r.date.slice(0, 7);
        const a = m.get(k) ?? { impressions: 0, clicks: 0, cost: 0, conversions: 0, convValue: 0 };
        a.impressions += Number(r.impressions); a.clicks += Number(r.clicks); a.cost += Number(r.cost); a.conversions += Number(r.conversions); a.convValue += Number(r.conv_value);
        m.set(k, a);
      }
      const adsMonthly = [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, a]) => ({ month, ...a }));

      const { data: terms } = await db.from("google_ads_items").select("label,clicks,impressions,cost,conversions").eq("customer_id", customerId).eq("kind", "search_term").order("cost", { ascending: false }).limit(300);
      const organic = await fetchTopQueries(target.siteUrl, isoDaysAgo(30), end, 1000, target.pathPrefix);
      const org = new Map(organic.map((q) => [norm(q.query), q]));
      const overlap: { term: string; adClicks: number; adCost: number; adConversions: number; orgClicks: number; orgImpressions: number; orgPosition: number }[] = [];
      const paidOnly: { term: string; adClicks: number; adCost: number; adConversions: number }[] = [];
      for (const t of terms ?? []) {
        const term = String(t.label ?? "");
        if (!term) continue;
        const o = org.get(norm(term));
        if (o) overlap.push({ term, adClicks: Number(t.clicks), adCost: Number(t.cost), adConversions: Number(t.conversions), orgClicks: o.clicks, orgImpressions: o.impressions, orgPosition: o.position });
        else paidOnly.push({ term, adClicks: Number(t.clicks), adCost: Number(t.cost), adConversions: Number(t.conversions) });
      }
      return NextResponse.json({
        ok: true, connected: true, brand: client?.name, customerId, currency: acct.currency ?? "IDR", lastSyncedAt: acct.last_synced_at,
        adsMonthly, overlap: overlap.slice(0, 15), paidOnly: paidOnly.slice(0, 15), termsChecked: (terms ?? []).length, organicQueries: organic.length,
      });
    }

    if (op === "trends") {
      if (!DATAFORSEO_CONFIGURED) return NextResponse.json({ ok: false, error: "DataForSEO is not configured, so Google Trends is unavailable." }, { status: 400 });
      let kws = (sp.get("keywords") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (!kws.length) kws = (await fetchTopQueries(target.siteUrl, start, end, 50, target.pathPrefix)).sort((a, b) => b.impressions - a.impressions).slice(0, 4).map((q) => q.query);
      if (!kws.length) return NextResponse.json({ ok: false, error: "No keywords to look up yet." }, { status: 400 });
      return NextResponse.json({ ok: true, ...(await fetchGoogleTrends(kws)) });
    }

    return NextResponse.json({ ok: false, error: "Unknown op" }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
