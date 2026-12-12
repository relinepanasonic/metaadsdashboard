import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { aiComplete, parseJsonAnswer } from "@/lib/services/ai";
import { draftPost } from "@/lib/services/contentWriter";
import { getHostedBlog } from "@/lib/services/clientBlog";
import { DEFAULT_MODEL } from "@/lib/seo/constants";

export const maxDuration = 300;

// POST { groupId, about } -> picks a supporting topic for this group's page, writes the draft, links it to the page.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
  const b = (await req.json().catch(() => ({}))) as { groupId?: string; about?: string };
  if (!b.groupId) return NextResponse.json({ ok: false, error: "Missing groupId" }, { status: 400 });

  const { data: g } = await db.from("keyword_groups").select("id,name,site_id,target_url").eq("id", b.groupId).maybeSingle();
  if (!g) return NextResponse.json({ ok: false, error: "Group not found" }, { status: 404 });
  if (!g.target_url) return NextResponse.json({ ok: false, error: "Choose the page for this group first. The article needs somewhere to link to." }, { status: 400 });
  const [{ data: ks }, { data: site }, { data: had }] = await Promise.all([
    db.from("saved_keywords").select("keyword,tier").eq("group_id", g.id).order("tier", { ascending: true }),
    db.from("search_console_sites").select("domain,label").eq("id", g.site_id).maybeSingle(),
    db.from("saved_keywords").select("keyword").eq("site_id", g.site_id).eq("source", "support"),
  ]);
  if (!ks?.length) return NextResponse.json({ ok: false, error: "Add keywords to this group first." }, { status: 400 });
  const anchor = ks[0].keyword as string;
  const about = b.about?.trim().slice(0, 600) ?? "";

  try {
    const a = await aiComplete({
      system: "You plan blog topics for SEO. Answer with one JSON object and nothing else.",
      user: `A sales page targets these keywords: ${ks.map((k) => k.keyword).join(", ")}. Business: ${about || site?.label || ""}.\nPropose ONE supporting blog topic in Bahasa Indonesia: a question or how-to a buyer searches before buying, related to the page but NOT the same search as the page (no "jual", "harga" or the bare product name). Do not repeat these: ${(had ?? []).map((h) => h.keyword).join("; ") || "none"}.\nReturn {"topic": "the search phrase, 4 to 10 words, lowercase"}`,
      maxTokens: 200,
      claudeModel: "claude-haiku-4-5-20251001",
      adaptiveThinking: false,
    });
    const topic = String(parseJsonAnswer<{ topic?: string }>(a.text).topic ?? "").trim().slice(0, 120);
    if (!topic) return NextResponse.json({ ok: false, error: "Could not think of a topic. Try again." }, { status: 500 });

    const { data: row, error: insErr } = await db.from("saved_keywords")
      .insert({ site_id: g.site_id, keyword: topic, source: "support", context: g.id, target_url: g.target_url, saved_by: me.id })
      .select("id").single();
    if (insErr || !row) return NextResponse.json({ ok: false, error: insErr?.message ?? "Could not save the topic." }, { status: 500 });

    const blog = await getHostedBlog(g.site_id as string);
    const draft = await draftPost(topic, DEFAULT_MODEL, { blog, support: { url: g.target_url as string, anchor, brand: (site?.label as string) ?? "", domain: (site?.domain as string) ?? "", about } });
    const { error: writeErr } = await db.from("saved_keywords")
      .update({ status: "drafted", draft_title: draft.title, draft_slug: draft.slug, draft_meta: draft.metaDescription, draft_excerpt: draft.excerpt, draft_html: draft.bodyHtml, draft_tag: draft.tag })
      .eq("id", row.id);
    if (writeErr) return NextResponse.json({ ok: false, error: writeErr.message }, { status: 500 });
    return NextResponse.json({ ok: true, id: row.id, title: draft.title });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
