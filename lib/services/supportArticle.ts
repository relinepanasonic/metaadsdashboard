// Supporting articles: one topic for a keyword group, written and linked to that group's page.
// Used by Blog → Topics and by the blog autopilot.
import { db } from "@/lib/supabase/db";
import { aiComplete, parseJsonAnswer } from "./ai";
import { draftPost } from "./contentWriter";
import { getHostedBlog } from "./clientBlog";
import { DEFAULT_MODEL, type ModelId } from "@/lib/seo/constants";

async function loadGroup(groupId: string) {
  if (!db) throw new Error("Supabase not configured");
  const { data: g } = await db.from("keyword_groups").select("id,name,site_id,target_url").eq("id", groupId).maybeSingle();
  if (!g) throw new Error("Group not found");
  const [{ data: ks }, { data: site }, { data: had }] = await Promise.all([
    db.from("saved_keywords").select("keyword,tier").eq("group_id", g.id).order("tier", { ascending: true }),
    db.from("search_console_sites").select("domain,label").eq("id", g.site_id).maybeSingle(),
    // Everything the site already wrote about, old posts included, so a topic never repeats an article that exists.
    db.from("saved_keywords").select("keyword,draft_title").eq("site_id", g.site_id).or("source.eq.support,status.eq.published,status.eq.drafted"),
  ]);
  if (!ks?.length) throw new Error("This group has no keywords yet.");
  return { g, ks, site, had: (had ?? []).flatMap((h) => [h.keyword as string, h.draft_title as string].filter(Boolean)) };
}

export async function suggestTopics(groupId: string, about: string, count = 3): Promise<string[]> {
  const { g, ks, site, had } = await loadGroup(groupId);
  const a = await aiComplete({
    system: "You plan blog topics for SEO. Answer with one JSON object and nothing else.",
    user: `A sales page (${g.name}) targets these keywords: ${ks.map((k) => k.keyword).join(", ")}. Business: ${about || site?.label || ""}.\nPropose ${count} supporting blog topics in Bahasa Indonesia: questions or how-tos a buyer searches before buying, related to the page but NOT the same search as the page (no "jual", "harga" or the bare product name). Make them clearly different from each other and from: ${had.join("; ") || "none"}.\nReturn {"topics": ["search phrase of 4 to 10 words, lowercase"]}`,
    maxTokens: 400,
    claudeModel: "claude-haiku-4-5-20251001",
    adaptiveThinking: false,
  });
  const t = parseJsonAnswer<{ topics?: string[] }>(a.text).topics ?? [];
  return t.map((x) => String(x).trim().slice(0, 120)).filter((x) => x && !had.includes(x)).slice(0, count);
}

export async function writeSupport(groupId: string, o: { topic?: string; about?: string; autopilot?: boolean; userId?: string | null; model?: ModelId }) {
  const about = (o.about ?? "").trim().slice(0, 600);
  const { g, ks, site } = await loadGroup(groupId);
  if (!g.target_url) throw new Error("Choose the page for this group in Keywords first. The article needs somewhere to link to.");
  const topic = (o.topic ?? "").trim().slice(0, 120) || (await suggestTopics(groupId, about, 1))[0];
  if (!topic) throw new Error("Could not think of a topic. Try again.");

  const { data: row, error: insErr } = await db!.from("saved_keywords")
    .insert({ site_id: g.site_id, keyword: topic, source: "support", context: g.id, target_url: g.target_url, saved_by: o.userId ?? null })
    .select("id").single();
  if (insErr || !row) throw new Error(/duplicate|unique/i.test(insErr?.message ?? "") ? "This topic is already in the list." : insErr?.message ?? "Could not save the topic.");

  try {
    const blog = await getHostedBlog(g.site_id as string);
    const draft = await draftPost(topic, o.model ?? DEFAULT_MODEL, { autopilot: o.autopilot, blog, support: { url: g.target_url as string, anchor: ks[0].keyword as string, brand: (site?.label as string) ?? "", domain: (site?.domain as string) ?? "", about } });
    const { error } = await db!.from("saved_keywords")
      .update({ status: "drafted", draft_title: draft.title, draft_slug: draft.slug, draft_meta: draft.metaDescription, draft_excerpt: draft.excerpt, draft_html: draft.bodyHtml, draft_tag: draft.tag })
      .eq("id", row.id);
    if (error) throw new Error(error.message);
    return { id: row.id as string, draft };
  } catch (e) {
    await db!.from("saved_keywords").delete().eq("id", row.id); // no half-made rows
    throw e;
  }
}
