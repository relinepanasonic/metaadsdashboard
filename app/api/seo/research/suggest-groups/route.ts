import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { aiComplete, parseJsonAnswer } from "@/lib/services/ai";
import { fetchSitePages } from "@/lib/services/sitePages";

export const maxDuration = 60;

interface In { keyword: string; volume: number; difficulty: number; intent: string | null }

// POST { siteId, about, metrics } -> keywords sorted into page groups with Priority 1/2/3 and the best existing page.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { siteId?: string; about?: string; metrics?: In[] };
  const metrics = (b.metrics ?? []).slice(0, 120);
  const about = (b.about ?? "").trim().slice(0, 600);
  if (!metrics.length) return NextResponse.json({ ok: false, error: "Analyse some keywords first." }, { status: 400 });
  if (!about) return NextResponse.json({ ok: false, error: "Describe your website first (Competitors step)." }, { status: 400 });

  let domain = "";
  if (db && b.siteId) { const { data } = await db.from("search_console_sites").select("domain").eq("id", b.siteId).maybeSingle(); domain = (data?.domain as string) ?? ""; }
  const pages = domain ? (await fetchSitePages(domain, 150)) : [];

  try {
    const list = metrics.map((m, i) => `${i + 1}. ${m.keyword} | vol ${m.volume} | difficulty ${m.difficulty} | ${m.intent ?? "unknown"}`).join("\n");
    const a = await aiComplete({
      system: `You are an SEO strategist. The website sells: "${about}". Sort the keywords into groups, one group per page of the website. Rules: (1) Skip keywords that do not fit what the website sells (other industries, a unit of measure, news, brands it does not sell). (2) Each group has EXACTLY ONE priority 1: the keyword we most want at #1 for that page, preferring buying intent (transactional or commercial) and good volume for its difficulty. (3) Priority 2 and 3 are close variations or supporting keywords for the same page, at most 3 in total. (4) Group by what one page can answer, not by single words. (5) "page" is the best matching URL from the list of existing pages, or null if none fits (a new page must be written). Never invent a URL. (6) Make 1 to 6 groups. Answer with one JSON object and nothing else.`,
      user: `Keywords:\n${list}\n\nExisting pages:\n${pages.length ? pages.join("\n") : "(none found)"}\n\nReturn {"groups":[{"name":"short page topic","page":"url or null","keywords":[{"n":keyword number,"tier":1|2|3}]}]}`,
      maxTokens: 1500,
      claudeModel: "claude-haiku-4-5-20251001",
      adaptiveThinking: false,
    });
    const j = parseJsonAnswer<{ groups?: { name?: string; page?: string | null; keywords?: { n: number; tier: number }[] }[] }>(a.text);
    const used = new Set<number>();
    const groups = (j.groups ?? []).map((g) => {
      const ks = (g.keywords ?? [])
        .map((k) => ({ n: Number(k.n), tier: Math.min(3, Math.max(1, Number(k.tier) || 2)) as 1 | 2 | 3 }))
        .filter((k) => Number.isInteger(k.n) && k.n >= 1 && k.n <= metrics.length && !used.has(k.n));
      ks.forEach((k) => used.add(k.n));
      if (ks.length && !ks.some((k) => k.tier === 1)) ks[0].tier = 1;
      let seenP1 = false;
      for (const k of ks) { if (k.tier === 1) { if (seenP1) k.tier = 2; seenP1 = true; } }
      const page = g.page && pages.includes(g.page) ? g.page : null;
      return { name: (g.name || (ks.length ? metrics[ks[0].n - 1].keyword : "Group")).toString().slice(0, 80), page, keywords: ks.map((k) => ({ ...metrics[k.n - 1], tier: k.tier })) };
    }).filter((g) => g.keywords.length);
    return NextResponse.json({ ok: true, groups, pagesFound: pages.length });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
