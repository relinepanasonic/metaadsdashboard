import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { aiComplete, parseSections } from "@/lib/services/ai";

export const maxDuration = 120;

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

export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });

  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as {
    siteId?: string;
    mode?: "ai" | "manual";
    topic?: string;
    title?: string;
    excerpt?: string;
    contentHtml?: string;
    category?: string;
    includeBacklink?: boolean;
    clientName?: string;
    targetUrl?: string;
    anchorText?: string;
    relAttr?: "dofollow" | "nofollow" | "sponsored";
  };

  if (!body.siteId) return NextResponse.json({ ok: false, error: "Choose a publisher website first." }, { status: 400 });

  const { data: site, error: siteErr } = await db.from("network_sites").select("*").eq("id", body.siteId).single();
  if (siteErr || !site) return NextResponse.json({ ok: false, error: "Publisher website not found." }, { status: 404 });

  const wantBacklink = Boolean(body.includeBacklink && body.targetUrl?.trim() && body.anchorText?.trim());
  const targetUrl = (body.targetUrl ?? "").trim();
  const anchorText = (body.anchorText ?? "").trim();
  const relAttr = body.relAttr === "nofollow" || body.relAttr === "sponsored" ? body.relAttr : "dofollow";

  let title = (body.title ?? "").trim();
  let excerpt = (body.excerpt ?? "").trim();
  let contentHtml = (body.contentHtml ?? "").trim();
  let keyTakeaways: string[] = [];
  let faqItems: { q: string; a: string }[] = [];
  let tags: string[] = [];
  let provider: string | undefined;

  if (body.mode === "ai") {
    const topic = (body.topic ?? "").trim();
    if (!topic) return NextResponse.json({ ok: false, error: "Enter a topic or keyword for AI writing." }, { status: 400 });

    const lang = site.language === "en" ? "English" : "Bahasa Indonesia";
    const relHtml = relAttr === "dofollow" ? 'rel="noopener"' : `rel="${relAttr} noopener"`;
    const backlinkInstruction = wantBacklink
      ? `Naturally weave ONE contextual editorial link inside a relevant body paragraph (never in the first sentence, never sound like an ad): <a href="${targetUrl}" target="_blank" ${relHtml}>${anchorText}</a>. Also mention 1–2 neutral public concepts or data references so the article reads like genuine journalism.`
      : `Do NOT include promotional links to any client site. Write a pure, helpful informational article.`;

    const system = `You are a senior editor for "${site.brand_name}" (niche: ${site.niche}). Write high-trust, helpful, GEO-friendly editorial articles in ${lang}. Avoid robotic fluff. Always output using the exact labelled sections requested.`;
    const user = `Write an original, deeply helpful article about: "${topic}".
Category: ${body.category || site.categories?.[0] || "Berita"}.
${backlinkInstruction}

Return ONLY these exact labelled sections (no markdown code fences around the whole answer):

===TITLE===
(Compelling SEO headline, max 70 chars)

===EXCERPT===
(2-sentence summary, max 180 chars)

===TAKEAWAYS===
- Bullet 1
- Bullet 2
- Bullet 3

===BODY===
(Clean semantic HTML using <p>, <h2>, <h3>, <ul>, <li>, <blockquote> — 700 to 1000 words, no <h1>, no <html>/<body> wrapper)

===FAQ===
Q: Question 1?
A: Clear concise answer 1.
Q: Question 2?
A: Clear concise answer 2.

===TAGS===
tag1, tag2, tag3`;

    const res = await aiComplete({
      system,
      user,
      maxTokens: 4000,
      claudeModel: "claude-sonnet-4-20250514",
    });
    provider = res.provider;

    const sec = parseSections(res.text, ["TITLE", "EXCERPT", "BODY"]);
    if (!sec) {
      return NextResponse.json({ ok: false, error: "AI returned an unexpected format. Please try again." }, { status: 500 });
    }

    title = sec.TITLE.replace(/^["'#\s]+|["'\s]+$/g, "");
    excerpt = sec.EXCERPT.trim();
    contentHtml = sec.BODY.replace(/^```html?\s*/i, "").replace(/\s*```$/, "").trim();

    // Guarantee the requested backlink is present if the user asked for it
    if (wantBacklink && !contentHtml.includes(targetUrl)) {
      contentHtml += `\n<p>Sebagai referensi tambahan terkait topik ini, Anda juga dapat meninjau <a href="${targetUrl}" target="_blank" ${relHtml}>${anchorText}</a>.</p>`;
    }

    if (sec.TAKEAWAYS) {
      keyTakeaways = sec.TAKEAWAYS.split(/\r?\n/)
        .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
        .filter(Boolean)
        .slice(0, 5);
    }
    if (sec.FAQ) {
      const pairs = [...sec.FAQ.matchAll(/Q:\s*(.+)\r?\nA:\s*([\s\S]+?)(?=\r?\nQ:|$)/gi)];
      faqItems = pairs.map((m) => ({ q: m[1].trim(), a: m[2].trim() })).slice(0, 5);
    }
    if (sec.TAGS) {
      tags = sec.TAGS.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 6);
    }
  } else {
    if (!title || !contentHtml) {
      return NextResponse.json({ ok: false, error: "Title and HTML content are required." }, { status: 400 });
    }
    if (wantBacklink && !contentHtml.includes(targetUrl)) {
      const relHtml = relAttr === "dofollow" ? 'rel="noopener"' : `rel="${relAttr} noopener"`;
      contentHtml += `\n<p>Referensi: <a href="${targetUrl}" target="_blank" ${relHtml}>${anchorText}</a>.</p>`;
    }
  }

  const slug = slugify(title) || `artikel-${Date.now()}`;
  const { data: saved, error: saveErr } = await db
    .from("network_articles")
    .upsert(
      {
        site_id: site.id,
        slug,
        title,
        excerpt,
        content_html: contentHtml,
        category: body.category || site.categories?.[0] || "Berita",
        tags,
        key_takeaways: keyTakeaways,
        faq_items: faqItems,
        reading_minutes: estimateReadingMinutes(contentHtml),
        status: "published",
        published_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "site_id,slug" }
    )
    .select("id,slug,title")
    .single();

  if (saveErr || !saved) {
    return NextResponse.json({ ok: false, error: saveErr?.message ?? "Failed to save article" }, { status: 500 });
  }

  if (wantBacklink) {
    await db.from("network_backlinks").insert({
      site_id: site.id,
      article_id: saved.id,
      client_name: (body.clientName ?? "").trim() || null,
      target_url: targetUrl,
      anchor_text: anchorText,
      rel_attr: relAttr,
    });
  }

  return NextResponse.json({
    ok: true,
    article: saved,
    provider,
    url: `https://${site.domain}/artikel/${saved.slug}`,
  });
}
