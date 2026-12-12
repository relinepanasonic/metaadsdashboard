import { createClient } from "@supabase/supabase-js";
import { aiComplete, parseSections } from "@/lib/services/ai";
import { fetchTrendHeadlineForNiche, pickCoverImage } from "@/lib/services/networkMedia";

function adminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 90);
}

function estimateReadingMinutes(html: string): number {
  const words = html.replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export interface WarmupRunResult {
  domain: string;
  ok: boolean;
  skipped?: string;
  title?: string;
  url?: string;
  provider?: string;
  error?: string;
}

export async function publishWarmupArticle(siteId: string): Promise<WarmupRunResult> {
  const db = adminDb();
  if (!db) return { domain: siteId, ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured" };

  const { data: site, error: siteErr } = await db.from("network_sites").select("*").eq("id", siteId).single();
  if (siteErr || !site) return { domain: siteId, ok: false, error: "Site not found" };

  // Fetch recent titles on this site so AI never repeats a topic
  const { data: existing } = await db
    .from("network_articles")
    .select("title")
    .eq("site_id", site.id)
    .order("published_at", { ascending: false })
    .limit(30);

  const existingTitles = (existing ?? []).map((r) => r.title as string);
  const categories: string[] = Array.isArray(site.categories) && site.categories.length > 0 ? site.categories : ["Berita", "Panduan"];
  const category = categories[existingTitles.length % categories.length];
  const lang = site.language === "en" ? "English" : "Bahasa Indonesia";

  const avoidBlock =
    existingTitles.length > 0
      ? `\nDO NOT repeat or overlap with these already-published titles on this site:\n${existingTitles.map((t) => `- ${t}`).join("\n")}\n`
      : "";

  // Newsroom & Magazine sites use today's public RSS headline as a fresh Trend-to-Analysis hook (never copy/rewrite)
  const useTrendHook = site.template === "newsroom" || site.template === "magazine";
  const trend = useTrendHook ? await fetchTrendHeadlineForNiche(site.niche, existingTitles) : null;
  const topicInstruction = trend
    ? `TODAY'S REAL TREND HOOK (from public Indonesian news headlines — DO NOT copy or paraphrase the news article; instead write an ORIGINAL "Dampak & Panduan Praktis" analysis inspired by this current event):
Headline: "${trend.title}" (${trend.source})
Angle: Explain what this development means for our readers in "${site.niche}" and give concrete steps, a comparison/impact table, and actionable advice.`
    : `Pick ONE fresh, specific, high-intent question or comparison topic in the "${category}" section for our niche "${site.niche}" (${site.tagline || site.brand_name}), and write a complete original article.`;

  const system = `You are the senior editor of "${site.brand_name}" (${site.domain}), an independent ${site.niche} publication in ${lang}. Write genuinely helpful, zero-fluff editorial articles engineered for Google SEO, AEO (Answer Engine Optimization / AI Overviews), and GEO (ChatGPT, Gemini, Perplexity citations). Never open with clichés like "Di era digital saat ini". Never include promotional or client backlinks during warmup.`;

  const user = `${topicInstruction}
${avoidBlock}
AEO & GEO Rules:
- Language: ${lang}, clear journalistic tone (zero fluff, no clickbait).
- Opening paragraph (<p>): Directly answer the main question in 40–60 factual words.
- Subheadings (<h2>): Use clear question/topic headings, starting each section with a direct 1–2 sentence answer.
- Include ONE clean HTML <table> (<thead> + <tbody>) summarizing criteria, steps, or comparisons so AI engines can cite it.
- Do NOT link to any client websites (pure informational warmup article).
- Return ONLY these exact labelled sections (no code fences):

===TITLE===
(Specific, helpful SEO/AEO headline, max 72 chars)

===EXCERPT===
(Direct 2-sentence answer summary, max 180 chars)

===TAKEAWAYS===
- Factual takeaway 1
- Factual takeaway 2
- Factual takeaway 3

===BODY===
(Clean semantic HTML using <p>, <h2>, <h3>, <table>, <ul>, <ol>, <li>, <blockquote> — 750 to 1,000 words, no <h1>)

===FAQ===
Q: Common reader question 1?
A: Direct 2-sentence factual answer 1.
Q: Common reader question 2?
A: Direct 2-sentence factual answer 2.
Q: Common reader question 3?
A: Direct 2-sentence factual answer 3.

===TAGS===
tag1, tag2, tag3, tag4`;

  try {
    const res = await aiComplete({
      system,
      user,
      maxTokens: 4000,
      claudeModel: "claude-haiku-4-5-20251001",
    });

    const sec = parseSections(res.text, ["TITLE", "EXCERPT", "BODY"]);
    if (!sec) throw new Error("AI returned unexpected section format");

    const title = sec.TITLE.replace(/^["'#\s]+|["'\s]+$/g, "");
    const excerpt = sec.EXCERPT.trim();
    const contentHtml = sec.BODY.replace(/^```html?\s*/i, "").replace(/\s*```$/, "").trim();
    const keyTakeaways = sec.TAKEAWAYS
      ? sec.TAKEAWAYS.split(/\r?\n/)
          .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
          .filter(Boolean)
          .slice(0, 5)
      : [];
    const faqItems = sec.FAQ
      ? [...sec.FAQ.matchAll(/Q:\s*(.+)\r?\nA:\s*([\s\S]+?)(?=\r?\nQ:|$)/gi)]
          .map((m) => ({ q: m[1].trim(), a: m[2].trim() }))
          .slice(0, 5)
      : [];
    const tags = sec.TAGS ? sec.TAGS.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 6) : [category];
    const slug = slugify(title) || `artikel-${Date.now()}`;
    const cover = pickCoverImage(site.niche, title);

    const { error: insErr } = await db.from("network_articles").upsert(
      {
        site_id: site.id,
        slug,
        title,
        excerpt,
        content_html: contentHtml,
        cover_image_url: cover.url,
        cover_image_alt: cover.alt,
        category,
        tags,
        key_takeaways: keyTakeaways,
        faq_items: faqItems,
        reading_minutes: estimateReadingMinutes(contentHtml),
        status: "published",
        published_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "site_id,slug" }
    );
    if (insErr) throw new Error(insErr.message);

    await db
      .from("network_sites")
      .update({
        last_autopublished_at: new Date().toISOString(),
        last_autopublish_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", site.id);

    return {
      domain: site.domain,
      ok: true,
      title,
      url: `https://${site.domain}/artikel/${slug}`,
      provider: res.provider,
    };
  } catch (e) {
    const msg = (e as Error).message || "Warmup publish failed";
    await db
      .from("network_sites")
      .update({ last_autopublish_error: msg.slice(0, 300), updated_at: new Date().toISOString() })
      .eq("id", site.id);
    return { domain: site.domain, ok: false, error: msg };
  }
}

export async function runNetworkWarmupCron(opts?: { budgetMs?: number; force?: boolean; concurrency?: number }): Promise<WarmupRunResult[]> {
  const db = adminDb();
  if (!db) return [];

  const startedAt = Date.now();
  const budgetMs = opts?.budgetMs ?? 150_000;
  const concurrency = Math.max(1, Math.min(8, opts?.concurrency ?? 5));

  const { data: sites, error } = await db
    .from("network_sites")
    .select("id,domain,last_autopublished_at")
    .eq("is_active", true)
    .eq("autopilot_enabled", true)
    .order("last_autopublished_at", { ascending: true, nullsFirst: true });

  if (error || !sites || sites.length === 0) return [];

  const results: WarmupRunResult[] = [];
  const twentyHoursMs = 20 * 3600_000;
  const due: { id: string; domain: string }[] = [];

  for (const s of sites) {
    if (!opts?.force && s.last_autopublished_at) {
      const elapsed = Date.now() - new Date(s.last_autopublished_at).getTime();
      if (elapsed < twentyHoursMs) {
        results.push({ domain: s.domain, ok: true, skipped: "already published today" });
        continue;
      }
    }
    due.push({ id: s.id, domain: s.domain });
  }

  // Run due sites in parallel batches (5 at a time) so all 15 sites complete in ~60-75s.
  for (let i = 0; i < due.length; i += concurrency) {
    if (Date.now() - startedAt > budgetMs) {
      for (const rem of due.slice(i)) {
        results.push({ domain: rem.domain, ok: true, skipped: "time budget reached (will run next cycle)" });
      }
      break;
    }
    const batch = due.slice(i, i + concurrency);
    const batchResults = await Promise.all(batch.map((s) => publishWarmupArticle(s.id)));
    results.push(...batchResults);
  }

  return results;
}
