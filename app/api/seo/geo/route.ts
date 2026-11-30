import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { aiComplete, parseJsonAnswer } from "@/lib/services/ai";

export const maxDuration = 120;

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

interface RealAlert {
  id: string;
  level: "critical" | "warning" | "info";
  title: string;
  detail: string;
}

async function auditLiveSiteForGeo(domain: string | null, backlinkCount: number): Promise<RealAlert[]> {
  const alerts: RealAlert[] = [];
  if (!domain) {
    alerts.push({
      id: "no-site",
      level: "warning",
      title: "No website linked to this workspace",
      detail: "Add this workspace's website in SEO #1 -> Websites to run live robots.txt and schema checks.",
    });
    return alerts;
  }

  const host = domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

  // 1. Live robots.txt check for AI crawlers
  try {
    const res = await fetch(`https://${host}/robots.txt`, {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": "RelineGeoAudit/1.0" },
      cache: "no-store",
    });
    if (res.ok) {
      const txt = await res.text();
      const blockedBots: string[] = [];
      for (const bot of ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) {
        const rx = new RegExp(`User-agent:\\s*${bot}[\\s\\S]*?Disallow:\\s*/\\s*(?:$|\\r?\\n)`, "i");
        if (rx.test(txt)) blockedBots.push(bot);
      }
      if (blockedBots.length > 0) {
        alerts.push({
          id: "blocked-bots",
          level: "critical",
          title: `robots.txt blocks ${blockedBots.join(", ")}`,
          detail: `Update https://${host}/robots.txt to allow these AI crawlers so AI engines can index and cite your pages.`,
        });
      } else {
        alerts.push({
          id: "bots-ok",
          level: "info",
          title: `AI crawlers allowed on ${host}`,
          detail: "robots.txt does not block GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, or Google-Extended.",
        });
      }
    }
  } catch {
    alerts.push({
      id: "robots-unreachable",
      level: "warning",
      title: `Could not fetch https://${host}/robots.txt`,
      detail: "Check that your website is reachable over HTTPS.",
    });
  }

  // 2. Live homepage JSON-LD schema check
  try {
    const res = await fetch(`https://${host}/`, {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": "RelineGeoAudit/1.0" },
      cache: "no-store",
    });
    if (res.ok) {
      const html = await res.text();
      const hasJsonLd = /application\/ld\+json/i.test(html);
      const hasFaq = /FAQPage/i.test(html);
      if (!hasJsonLd) {
        alerts.push({
          id: "no-jsonld",
          level: "warning",
          title: `No JSON-LD structured data found on ${host}`,
          detail: "Add Organization and FAQPage JSON-LD schema to your homepage so AI engines understand your brand entity.",
        });
      } else if (!hasFaq) {
        alerts.push({
          id: "no-faq",
          level: "warning",
          title: `Add FAQPage schema to key pages on ${host}`,
          detail: "JSON-LD is present, but FAQPage schema was not detected on the homepage. Structured Q&As raise AI Overview citations.",
        });
      }
    }
  } catch {
    // skip if unreachable
  }

  // 3. Backlink Network GEO citations signal
  if (backlinkCount === 0) {
    alerts.push({
      id: "no-network-citations",
      level: "warning",
      title: "0 editorial citations in your Backlink Network yet",
      detail: "Publish 3–5 comparison or guide articles mentioning this workspace in Backlink Network to strengthen third-party AI citations.",
    });
  } else {
    alerts.push({
      id: "network-citations-ok",
      level: "info",
      title: `${backlinkCount} editorial citation${backlinkCount === 1 ? "" : "s"} active in Backlink Network`,
      detail: "Independent editorial articles with tables & FAQ schema reinforce your brand entity across AI search engines.",
    });
  }

  return alerts;
}

export async function GET(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured" }, { status: 500 });

  const clientId = (req.nextUrl.searchParams.get("clientId") ?? "").trim();
  const domain = (req.nextUrl.searchParams.get("domain") ?? "").trim() || null;
  const brandName = (req.nextUrl.searchParams.get("brandName") ?? "").trim();

  if (!clientId) return NextResponse.json({ ok: true, prompts: [], alerts: [], needsMigration: false });

  const [promptsRes, blRes] = await Promise.all([
    db.from("geo_prompts").select("*").eq("client_id", clientId).order("created_at", { ascending: false }),
    db.from("network_backlinks").select("id,client_name,target_url"),
  ]);

  if (promptsRes.error) {
    const missing = /geo_prompts|does not exist|schema cache/i.test(promptsRes.error.message);
    return NextResponse.json(
      { ok: false, needsMigration: missing, error: missing ? "Run migration 0036_geo_tracker.sql in Supabase first." : promptsRes.error.message },
      { status: 500 }
    );
  }

  const host = domain ? domain.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0] : "";
  const wsName = brandName.toLowerCase();
  const backlinkCount = (blRes.data ?? []).filter((b) => {
    const cn = ((b.client_name as string | null) ?? "").trim().toLowerCase();
    const t = ((b.target_url as string | null) ?? "").toLowerCase();
    return (wsName && cn === wsName) || (host && t.includes(host));
  }).length;

  const alerts = await auditLiveSiteForGeo(domain, backlinkCount);

  return NextResponse.json({
    ok: true,
    prompts: promptsRes.data ?? [],
    alerts,
    backlinkCount,
  });
}

export async function POST(req: NextRequest) {
  try {
    if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    const db = adminDb();
    if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured" }, { status: 500 });

    const body = (await req.json().catch(() => ({}))) as {
      action?: "add" | "suggest" | "check";
      clientId?: string;
      brandName?: string;
      domain?: string;
      prompt?: string;
      promptId?: string;
    };

    const clientId = (body.clientId ?? "").trim();
    if (!clientId) return NextResponse.json({ ok: false, error: "Missing workspace clientId" }, { status: 400 });

    // 1. Add a single custom prompt
    if (body.action === "add") {
      const prompt = (body.prompt ?? "").trim();
      if (!prompt) return NextResponse.json({ ok: false, error: "Enter a prompt to track" }, { status: 400 });
      const { data, error } = await db
        .from("geo_prompts")
        .insert({ client_id: clientId, prompt, engine: "Claude" })
        .select("*")
        .single();
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, prompt: data });
    }

    // 2. AI-generate 5 realistic prompts tailored to THIS workspace's ACTUAL live website content
    if (body.action === "suggest") {
      const brand = (body.brandName ?? "").trim() || "this brand";
      const domain = (body.domain ?? "").trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");

      // Fetch live homepage metadata + visible text so AI knows the EXACT niche (e.g. Catholic vs business vs AC)
      let siteContext = "";
      if (domain) {
        try {
          const siteRes = await fetch(`https://${domain}/`, {
            signal: AbortSignal.timeout(6000),
            headers: { "User-Agent": "RelineGeoAudit/1.0" },
            cache: "no-store",
          });
          if (siteRes.ok) {
            const html = await siteRes.text();
            const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
            const desc =
              (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
                html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)?.[1] ??
                "")
                .replace(/\s+/g, " ")
                .trim();
            const plain = html
              .replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, " ")
              .replace(/<[^>]+>/g, " ")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 1400);
            siteContext = `\nLIVE WEBSITE SNAPSHOT (STRICT SOURCE OF TRUTH):\nTitle: ${title}\nMeta Description: ${desc}\nHomepage Text: ${plain}\n`;
          }
        } catch {
          // continue with brand/domain only if unreachable
        }
      }

      const res = await aiComplete({
        system:
          "You generate realistic Indonesian user search prompts that people type into ChatGPT, Gemini, or Perplexity. You MUST strictly stay within the exact niche, religion, audience, and offerings shown in the live website snapshot. Never guess a different religion or industry. Return bare JSON only.",
        user: `Brand: "${brand}"${domain ? `\nWebsite: https://${domain}` : ""}${siteContext}
Generate 5 realistic Indonesian prompts that real users ask AI chatbots where this brand SHOULD ideally be recommended.
STRICT RULES:
- Match the EXACT niche/religion/products from the live website snapshot above (for example, if the site is Katolik/Kristen, ALL 5 prompts MUST be strictly about Katolik/Kristen — Jadwal Misa, Alkitab Katolik, renungan Katolik/Kristen, paroki, etc.).
- Do NOT include the brand name "${brand}" inside the prompts — write natural user questions.
Return bare JSON: {"prompts":["...","...","...","...","..."]}`,
        maxTokens: 700,
        claudeModel: "claude-sonnet-5",
      });
      let list: string[] = [];
      try {
        const parsed = parseJsonAnswer<{ prompts?: string[] }>(res.text);
        list = (parsed.prompts ?? []).map((p) => p.trim()).filter(Boolean).slice(0, 6);
      } catch {
        list = res.text
          .split(/\r?\n/)
          .map((l) => l.replace(/^[-*•\d.)\s"]+|[",]+$/g, "").trim())
          .filter((l) => l.length > 10)
          .slice(0, 5);
      }
      if (list.length === 0) return NextResponse.json({ ok: false, error: "Could not generate prompts. Please try again." }, { status: 500 });

      const { data, error } = await db
        .from("geo_prompts")
        .insert(list.map((prompt) => ({ client_id: clientId, prompt, engine: res.provider === "qwen" ? "Qwen" : "Claude" })))
        .select("*");
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, prompts: data });
    }

    // 3. Run real AI citation check on 1 prompt or all prompts for this workspace
    if (body.action === "check") {
      const brand = (body.brandName ?? "").trim();
      const domain = (body.domain ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];

      let q = db.from("geo_prompts").select("*").eq("client_id", clientId).order("created_at", { ascending: false }).limit(8);
      if (body.promptId) q = q.eq("id", body.promptId);
      const { data: rows, error } = await q;
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      if (!rows || rows.length === 0) return NextResponse.json({ ok: false, error: "Add prompts first before running a check." }, { status: 400 });

      const brandNeedle = brand.toLowerCase();
      let checked = 0;

      for (const row of rows) {
        const ans = await aiComplete({
          system: "You are a helpful AI assistant answering a user in Indonesia. Give a concise, factual answer (3–5 sentences) naming the top specific brands, websites, or platforms you recommend for this query.",
          user: row.prompt as string,
          maxTokens: 450,
          claudeModel: "claude-sonnet-5",
        });

        const lower = ans.text.toLowerCase();
        const mentioned = Boolean((brandNeedle && lower.includes(brandNeedle)) || (domain && lower.includes(domain)));

        let competitors: string[] = [];
        try {
          const ext = await aiComplete({
            system: "Extract up to 4 specific brand, company, or website names recommended in the text below (excluding the target brand). Return bare JSON: {\"competitors\":[\"...\"]}",
            user: `Target brand to exclude: "${brand}" (${domain})\n\nText:\n${ans.text}`,
            maxTokens: 200,
            claudeModel: "claude-sonnet-5",
          });
          const parsed = parseJsonAnswer<{ competitors?: string[] }>(ext.text);
          competitors = (parsed.competitors ?? []).map((c) => c.trim()).filter(Boolean).slice(0, 4);
        } catch {
          competitors = [];
        }

        await db
          .from("geo_prompts")
          .update({
            engine: ans.provider === "qwen" ? "Qwen" : "Claude",
            mentioned,
            competitors,
            answer_excerpt: ans.text.slice(0, 500),
            checked_at: new Date().toISOString(),
          })
          .eq("id", row.id);
        checked++;
      }

      return NextResponse.json({ ok: true, checked });
    }

    return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "Unexpected server error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured" }, { status: 500 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ ok: false, error: "Missing id" }, { status: 400 });

  const { error } = await db.from("geo_prompts").delete().eq("id", id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
