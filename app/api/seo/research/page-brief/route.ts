import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { aiComplete, parseSections } from "@/lib/services/ai";
import { fetchSitePages } from "@/lib/services/sitePages";

export const maxDuration = 90;

// POST { groupId, about } -> a ready-to-paste build prompt (for Antigravity or any coding agent) for the page this group needs.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
  const b = (await req.json().catch(() => ({}))) as { groupId?: string; about?: string };
  if (!b.groupId) return NextResponse.json({ ok: false, error: "Missing groupId" }, { status: 400 });

  const { data: g } = await db.from("keyword_groups").select("id,name,site_id").eq("id", b.groupId).maybeSingle();
  if (!g) return NextResponse.json({ ok: false, error: "Group not found" }, { status: 404 });
  const [{ data: ks }, { data: site }] = await Promise.all([
    db.from("saved_keywords").select("keyword,volume,difficulty,tier").eq("group_id", g.id).order("tier", { ascending: true }),
    db.from("search_console_sites").select("domain,label").eq("id", g.site_id).maybeSingle(),
  ]);
  if (!ks?.length) return NextResponse.json({ ok: false, error: "Add keywords to this group first." }, { status: 400 });
  const domain = (site?.domain as string) || "";
  const pages = domain ? await fetchSitePages(domain, 60) : [];
  const kwText = ks.map((k) => `P${k.tier ?? 2}: ${k.keyword} (${k.volume ?? "?"} searches/month, difficulty ${k.difficulty ?? "?"})`).join("\n");

  try {
    const a = await aiComplete({
      system: `You write build instructions for a coding agent (Google Antigravity) that will create ONE new page on an existing website. You are an SEO lead. Decide the page type from the Priority 1 keyword: buying intent (product, category, price, "jual", "beli", "harga") = a landing or category page that sells; informational intent (how to, what is, guide) = a long-form article. Write the instruction in English, but all page copy must be in Bahasa Indonesia. Never invent prices, specifications, certifications, stock, customer names or awards: use clearly marked [FILL IN] placeholders. Answer ONLY with these three sections, each starting with its marker on its own line:\n===TYPE===\n(one of: landing page, category page, article)\n===SLUG===\n(the URL path, lowercase, hyphens, e.g. /timbangan-digital)\n===PROMPT===\n(the full instruction)`,
      user: `Website: ${domain || "(unknown)"} (${site?.label ?? ""})\nWhat the business sells: ${b.about?.trim() || "(not stated)"}\nGroup / page topic: ${g.name}\n\nKeywords for this page:\n${kwText}\n\nExisting pages on the site (for internal links and to avoid duplicates):\n${pages.length ? pages.join("\n") : "(sitemap not found)"}\n\nThe PROMPT must contain, in this order: 1) Goal and the page type. 2) First, inspect the existing codebase and reuse its framework, layout, components, styling and header/footer; do not add a new framework. 3) The URL path. 4) Title tag (under 60 characters, P1 keyword near the start) and meta description (under 155 characters). 5) One H1 with the P1 keyword, plus an H2/H3 outline; place P2 and P3 naturally in headings or copy, never stuffed. 6) Section-by-section copy direction (not the finished copy unless short), tone, and a primary call to action (WhatsApp or contact button). 7) A short FAQ block (4 to 6 questions people really ask) with FAQPage JSON-LD, and Product/LocalBusiness or Article schema as fits. 8) Internal links to 3 to 5 of the existing pages above, with suggested anchor text, and a note to add a link to this new page from the homepage or a related page. 9) Images: descriptive file names and alt text, lazy loading, mobile first, fast loading. 10) Add the page to the sitemap. 11) Final checklist and a reminder to leave [FILL IN] placeholders for facts the owner must supply.`,
      maxTokens: 3500,
      claudeModel: "claude-sonnet-5",
      adaptiveThinking: false,
    });
    const s = parseSections(a.text, ["TYPE", "SLUG", "PROMPT"]);
    if (!s) return NextResponse.json({ ok: true, type: "page", slug: "", prompt: a.text, model: a.provider });
    return NextResponse.json({ ok: true, type: s.TYPE.trim(), slug: s.SLUG.trim(), prompt: s.PROMPT, model: a.provider });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
