// Weekly keyword refill: keeps each blog-autopilot site's pool of unused keywords filled.
// Sources, in order: Search Console queries -> related keywords -> long-tail question variants.
// Never touches focus rows or rows that are already drafted/published.
import { db } from "@/lib/supabase/db";
import { fetchKeywordIdeas, fetchKeywordOverview } from "./dataforseo";
import { SEARCH_CONSOLE_CONFIGURED, fetchTopQueries, resolveProperty } from "./searchConsole";
import { aiComplete, parseJsonAnswer } from "./ai";
import { REFILL_BELOW, WARN_BELOW, filterCandidates, howManyToAdd, isInformational, isNearDuplicate, needsRefill, type Candidate, type Rejected } from "@/lib/seo/keywordPool";

export interface RefillReport {
  siteId: string;
  site: string;
  mode: "live" | "dry-run";
  status: "ok" | "healthy" | "dry-run" | "warning" | "error";
  unusedBefore: number;
  found: number;
  rejected: Rejected[];
  added: (Candidate & { note?: string })[];
  filled: number; // idea rows that got volume / difficulty / CPC filled in
  message: string;
  error?: string;
}

const DAY = 86_400_000;
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

// Unused keywords the autopilot can really use: not a focus keyword, not in a group, and not a repeat of an article that already exists.
async function unusedCount(siteId: string): Promise<number> {
  const [ideas, done] = await Promise.all([
    db!.from("saved_keywords").select("keyword").eq("site_id", siteId).eq("status", "idea").eq("focus", false).is("group_id", null).limit(1000),
    db!.from("saved_keywords").select("keyword,draft_title").eq("site_id", siteId).neq("status", "idea").limit(2000),
  ]);
  const written = (done.data ?? []).flatMap((d) => [d.keyword as string, d.draft_title as string].filter(Boolean));
  return (ideas.data ?? []).filter((i) => !written.some((w) => isNearDuplicate(i.keyword as string, w))).length;
}

// Idea rows with no numbers yet get volume, difficulty and CPC. Focus rows are left alone.
async function fillMetrics(siteId: string, write: boolean): Promise<number> {
  const { data } = await db!.from("saved_keywords").select("id,keyword").eq("site_id", siteId).eq("status", "idea").eq("focus", false).or("volume.is.null,difficulty.is.null").limit(300);
  const rows = data ?? [];
  if (!write || !rows.length) return rows.length;
  let filled = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const overview = await fetchKeywordOverview(batch.map((r) => r.keyword as string));
    const by = new Map(overview.map((o) => [o.keyword.toLowerCase(), o]));
    for (const r of batch) {
      const o = by.get((r.keyword as string).toLowerCase());
      if (!o) continue;
      const { error } = await db!.from("saved_keywords").update({ volume: o.volume, difficulty: o.difficulty, cpc_usd: o.cpcUsd }).eq("id", r.id).eq("focus", false).eq("status", "idea");
      if (!error) filled++;
    }
  }
  return filled;
}

async function offTopic(about: string, domain: string, keywords: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!about || !keywords.length) return out;
  for (let i = 0; i < keywords.length; i += 120) {
    const part = keywords.slice(i, i + 120);
    try {
      const a = await aiComplete({
        system: `You clean keyword lists for an SEO team. The website (${domain}) is about: "${about}". A keyword is RELATED if a reader of this website could plausibly search it and be helped by an article on it. It is UNRELATED if it is about another industry or topic (gambling, banking, games, adult, news, unrelated brands). When unsure, keep it. Answer with one JSON object and nothing else.`,
        user: `Keywords:\n${part.map((k, n) => `${n + 1}. ${k}`).join("\n")}\n\nReturn {"unrelated": [numbers]}`,
        maxTokens: 600,
        claudeModel: "claude-haiku-4-5-20251001",
        adaptiveThinking: false,
      });
      const j = parseJsonAnswer<{ unrelated?: number[] }>(a.text);
      for (const n of j.unrelated ?? []) if (Number.isInteger(n) && n >= 1 && n <= part.length) out.add(part[n - 1].toLowerCase());
    } catch { /* if the AI is down, keep everything: the other filters still apply */ }
  }
  return out;
}

export async function refillSite(siteId: string, opts: { force?: boolean; forceDry?: boolean; about?: string } = {}): Promise<RefillReport> {
  const empty = (over: Partial<RefillReport>): RefillReport => ({ siteId, site: "", mode: "dry-run", status: "error", unusedBefore: 0, found: 0, rejected: [], added: [], filled: 0, message: "", ...over });
  if (!db) return empty({ error: "Database not configured", message: "Database not configured" });
  const { data: site } = await db.from("search_console_sites").select("id,domain,label,site_url").eq("id", siteId).maybeSingle();
  if (!site) return empty({ error: "Website not found", message: "Website not found" });
  const { data: st } = await db.from("keyword_refill_settings").select("live,min_volume,blocklist,about").eq("site_id", siteId).maybeSingle();
  const live = Boolean(st?.live) && !opts.forceDry;
  const base = empty({ site: site.label as string, mode: live ? "live" : "dry-run" });

  try {
    // A website that uses keyword groups gets its topics from the groups, so there is no pool to refill (and nothing to pay for).
    const { count: pages } = await db.from("keyword_groups").select("id", { count: "exact", head: true }).eq("site_id", siteId).not("target_url", "is", null);
    if (pages) return { ...base, status: "healthy", message: `Uses keyword groups (${pages} with a page): topics come from the groups, so nothing to refill.` };

    const unused = await unusedCount(siteId);
    base.unusedBefore = unused;
    const filledCount = await fillMetrics(siteId, live);
    base.filled = filledCount;

    if (!needsRefill(unused) && !opts.force) return { ...base, status: "healthy", message: `Pool healthy: ${unused} unused keywords (refill below ${REFILL_BELOW}).` };

    const want = howManyToAdd(unused) || 40;
    const [all, titles] = await Promise.all([
      db.from("saved_keywords").select("keyword,status,focus,draft_title,draft_slug,published_url").eq("site_id", siteId),
      db.from("saved_keywords").select("keyword").eq("site_id", siteId).in("status", ["published", "drafted"]),
    ]);
    const rows = all.data ?? [];
    const existing = [...rows.map((r) => r.keyword as string), ...rows.map((r) => r.draft_title as string).filter(Boolean), ...rows.map((r) => String(r.draft_slug ?? "").replace(/-/g, " ")).filter(Boolean)];
    const candidates: Candidate[] = [];
    const push = (c: Candidate) => { if (!candidates.some((x) => x.keyword.toLowerCase() === c.keyword.toLowerCase())) candidates.push(c); };

    // a. Search Console: Google already shows the site for these (position 8-40).
    if (SEARCH_CONSOLE_CONFIGURED) {
      const property = (site.site_url as string | null) || (await resolveProperty(String(site.domain).split("/")[0]));
      if (property) {
        const q = await fetchTopQueries(property, day(Date.now() - 90 * DAY), day(Date.now() - 3 * DAY), 500).catch(() => []);
        for (const r of q) if (r.impressions > 0 && r.position >= 8 && r.position <= 40) push({ keyword: r.query, volume: null, difficulty: null, cpcUsd: null, origin: "search-console" });
      }
    }

    // b. Related keywords, seeded from the focus keywords and the latest published ones.
    const seeds = [
      ...rows.filter((r) => r.focus).map((r) => r.keyword as string),
      ...(titles.data ?? []).map((r) => r.keyword as string),
    ].filter((k, i, a) => a.indexOf(k) === i).slice(0, 6);
    for (const seed of seeds) {
      const ideas = await fetchKeywordIdeas(seed, 60).catch(() => []);
      for (const k of ideas) push({ keyword: k.keyword, volume: k.volume, difficulty: k.difficulty, cpcUsd: k.cpcUsd, origin: "related" });
    }

    // c. Question / long-tail variants of the seeds, with their real numbers.
    const variants = seeds.flatMap((s) => [`cara ${s}`, `apa itu ${s}`, `kenapa ${s}`, `contoh ${s}`]);
    if (variants.length) {
      const ov = await fetchKeywordOverview(variants).catch(() => []);
      for (const k of ov) push({ keyword: k.keyword, volume: k.volume, difficulty: k.difficulty, cpcUsd: k.cpcUsd, origin: "long-tail" });
    }

    // Search Console queries have no numbers yet: look them up so every row is stored with metrics.
    const noNums = candidates.filter((c) => c.volume == null);
    if (noNums.length) {
      const ov = await fetchKeywordOverview(noNums.map((c) => c.keyword).slice(0, 100)).catch(() => []);
      const by = new Map(ov.map((o) => [o.keyword.toLowerCase(), o]));
      for (const c of noNums) {
        const o = by.get(c.keyword.toLowerCase());
        if (o) Object.assign(c, { volume: o.volume, difficulty: o.difficulty, cpcUsd: o.cpcUsd });
      }
    }

    base.found = candidates.length;
    const { keep, rejected } = filterCandidates(candidates, existing, {
      minVolume: Number(st?.min_volume ?? 10),
      blocklist: String(st?.blocklist ?? "").split(","),
    });
    // Off-topic check on whatever survived; informational intent and Search Console first, then by volume.
    const bad = await offTopic(String(st?.about || opts.about || ""), String(site.domain), keep.map((k) => k.keyword));
    const onTopic = keep.filter((k) => !bad.has(k.keyword.toLowerCase()));
    for (const k of keep) if (bad.has(k.keyword.toLowerCase())) rejected.push({ keyword: k.keyword, reason: "off-topic for this website" });
    const rank = (c: Candidate) => (c.origin === "search-console" ? 3 : 0) + (isInformational(c.keyword) ? 2 : 0) + Math.log10((c.volume ?? 0) + 1) - (c.difficulty ?? 30) / 100;
    const chosen = onTopic.sort((a, b) => rank(b) - rank(a)).slice(0, want);

    base.rejected = rejected;
    base.added = chosen;

    if (live && chosen.length) {
      const { error } = await db.from("saved_keywords").insert(
        chosen.map((c) => ({ site_id: siteId, keyword: c.keyword, volume: c.volume, difficulty: c.difficulty, cpc_usd: c.cpcUsd, source: "auto-weekly", status: "idea", focus: false }))
      );
      if (error) throw new Error(error.message);
    }
    const lowAfter = unused + (live ? chosen.length : 0) < WARN_BELOW && chosen.length === 0;
    return {
      ...base,
      status: lowAfter ? "warning" : live ? "ok" : "dry-run",
      message: lowAfter
        ? `Warning: only ${unused} unused keywords left and nothing new was found. The autopilot will stop soon.`
        : live ? `Added ${chosen.length} keywords (pool was ${unused}).` : `Dry run: would add ${chosen.length} keywords (pool is ${unused}). Nothing was saved.`,
    };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return { ...base, status: "error", error, message: error };
  }
}

async function record(r: RefillReport) {
  await db!.from("keyword_refill_log").insert({
    site_id: r.siteId,
    unused_before: r.unusedBefore,
    found: r.found,
    rejected_duplicates: r.rejected.length,
    inserted: r.mode === "live" ? r.added.length : 0,
    status: r.status,
    error: r.error ?? null,
    detail: { mode: r.mode, filled: r.filled, message: r.message, added: r.added.map((a) => ({ keyword: a.keyword, volume: a.volume, difficulty: a.difficulty, origin: a.origin })), rejected: r.rejected.slice(0, 200) },
  });
}

// Every site with the blog autopilot switched on.
export async function runWeeklyRefill(opts: { siteId?: string; dryRun?: boolean; force?: boolean } = {}): Promise<RefillReport[]> {
  if (!db) return [];
  const { data } = await db.from("autopilot_settings").select("site_id").eq("kind", "blog").eq("enabled", true).not("site_id", "is", null);
  const ids = [...new Set((data ?? []).map((d) => d.site_id as string))].filter((id) => !opts.siteId || id === opts.siteId);
  const out: RefillReport[] = [];
  for (const id of ids) {
    const r = await refillSite(id, { forceDry: opts.dryRun, force: opts.force });
    await record(r).catch(() => {});
    out.push(r);
  }
  return out;
}

// What the card shows: the last run per site and the live pool size.
export async function refillStatus() {
  if (!db) return [];
  const { data: auto } = await db.from("autopilot_settings").select("site_id").eq("kind", "blog").eq("enabled", true).not("site_id", "is", null);
  const ids = [...new Set((auto ?? []).map((d) => d.site_id as string))];
  if (!ids.length) return [];
  const [sites, logs, settings] = await Promise.all([
    db.from("search_console_sites").select("id,label,domain").in("id", ids),
    db.from("keyword_refill_log").select("site_id,created_at,unused_before,inserted,status,error,detail").in("site_id", ids).order("created_at", { ascending: false }).limit(100),
    db.from("keyword_refill_settings").select("site_id,live").in("site_id", ids),
  ]);
  return Promise.all(
    (sites.data ?? []).map(async (s) => {
      const last = (logs.data ?? []).find((l) => l.site_id === s.id) ?? null;
      const lastReal = (logs.data ?? []).find((l) => l.site_id === s.id && l.status !== "dry-run" && l.status !== "healthy");
      const unused = await unusedCount(s.id as string);
      return {
        siteId: s.id as string,
        label: s.label as string,
        domain: s.domain as string,
        unused,
        live: Boolean(settings.data?.find((x) => x.site_id === s.id)?.live),
        warning: unused < WARN_BELOW,
        last: last && { at: last.created_at as string, status: last.status as string, inserted: last.inserted as number, error: last.error as string | null, detail: last.detail as { message?: string; added?: { keyword: string; volume: number | null }[]; rejected?: Rejected[] } | null },
        lastAdded: lastReal ? { at: lastReal.created_at as string, inserted: lastReal.inserted as number } : null,
      };
    })
  );
}
