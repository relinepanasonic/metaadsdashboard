import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { DATAFORSEO_CONFIGURED, fetchMapsPlaces, type MapsPlace } from "@/lib/services/dataforseo";
import { CITIES } from "@/lib/seo/cities";

export const maxDuration = 120;

const plain = (s: string) => s.toLowerCase().replace(/\b(pt|cv|ud|toko)\b/g, " ").replace(/[^a-z0-9]+/g, "");

// POST { siteId, name, city, keywords[] } -> where this business appears on Google Maps for each keyword.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!DATAFORSEO_CONFIGURED) return NextResponse.json({ ok: false, error: "DataForSEO is not configured yet." }, { status: 400 });
  const b = (await req.json().catch(() => ({}))) as { siteId?: string; name?: string; city?: string; keywords?: string[] };
  const keywords = [...new Set((b.keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean))].slice(0, 10);
  const name = plain(b.name ?? "");
  const point = CITIES[b.city ?? ""];
  if (!b.siteId || name.length < 3 || !point || !keywords.length) return NextResponse.json({ ok: false, error: "Give the business name, the city and at least one keyword." }, { status: 400 });

  const { data: site } = db ? await db.from("search_console_sites").select("domain").eq("id", b.siteId).maybeSingle() : { data: null };
  const domain = String(site?.domain ?? "").split("/")[0].replace(/^www\./, "").toLowerCase();
  const isMine = (p: MapsPlace) => (domain && p.domain.toLowerCase() === domain) || plain(p.name).includes(name);

  const results: { keyword: string; mine: MapsPlace | null; top: (MapsPlace & { mine: boolean })[]; error?: string }[] = [];
  // Two at a time, to stay well inside the provider's limits.
  for (let i = 0; i < keywords.length; i += 2) {
    results.push(
      ...(await Promise.all(
        keywords.slice(i, i + 2).map(async (keyword) => {
          try {
            const places = await fetchMapsPlaces(keyword, point);
            return { keyword, mine: places.find(isMine) ?? null, top: places.slice(0, 5).map((p) => ({ ...p, mine: isMine(p) })) };
          } catch (e) {
            return { keyword, mine: null, top: [], error: e instanceof Error ? e.message : String(e) };
          }
        })
      ))
    );
  }
  return NextResponse.json({ ok: true, results });
}
