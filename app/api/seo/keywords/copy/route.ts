import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";

interface KeywordRow {
  keyword: string;
  volume: number | null;
  difficulty: number | null;
  cpc_usd: number | null;
  source: string;
  context: string | null;
  group_id: string | null;
  tier: number | null;
}

// POST { fromSiteId, toSiteId } -> copies the keyword research (shortlist, groups, priorities) from one
// website of a workspace to another. Articles, page addresses and publishing history are never copied.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
  const { fromSiteId, toSiteId } = (await req.json().catch(() => ({}))) as { fromSiteId?: string; toSiteId?: string };
  if (!fromSiteId || !toSiteId || fromSiteId === toSiteId) return NextResponse.json({ ok: false, error: "Pick another website to copy from." }, { status: 400 });

  const { data: sites } = await db.from("search_console_sites").select("id,client_id").in("id", [fromSiteId, toSiteId]);
  if (sites?.length !== 2 || !sites[0].client_id || sites[0].client_id !== sites[1].client_id) {
    return NextResponse.json({ ok: false, error: "Both websites must belong to the same workspace." }, { status: 400 });
  }

  const [rows, fromGroups, toGroups, existing] = await Promise.all([
    db.from("saved_keywords").select("keyword,volume,difficulty,cpc_usd,source,context,group_id,tier").eq("site_id", fromSiteId).neq("source", "support"),
    db.from("keyword_groups").select("id,name").eq("site_id", fromSiteId).order("created_at", { ascending: true }),
    db.from("keyword_groups").select("id,name").eq("site_id", toSiteId),
    db.from("saved_keywords").select("keyword").eq("site_id", toSiteId),
  ]);
  const failed = rows.error || fromGroups.error || toGroups.error || existing.error;
  if (failed) return NextResponse.json({ ok: false, error: failed.message }, { status: 500 });

  // Groups are matched by name, so copying twice does not make duplicates.
  const byName = new Map((toGroups.data ?? []).map((g) => [String(g.name).toLowerCase(), g.id as string]));
  const groupMap = new Map<string, string>();
  let groups = 0;
  for (const g of fromGroups.data ?? []) {
    let id = byName.get(String(g.name).toLowerCase());
    if (!id) {
      const { data, error } = await db.from("keyword_groups").insert({ site_id: toSiteId, name: g.name, target_url: null }).select("id").single();
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      id = data.id as string;
      groups++;
    }
    groupMap.set(g.id as string, id);
  }

  const have = new Set((existing.data ?? []).map((k) => String(k.keyword).toLowerCase()));
  const fresh: Record<string, unknown>[] = [];
  for (const k of (rows.data ?? []) as KeywordRow[]) {
    const key = k.keyword.toLowerCase();
    if (have.has(key)) continue;
    have.add(key);
    fresh.push({
      site_id: toSiteId,
      keyword: k.keyword,
      volume: k.volume,
      difficulty: k.difficulty,
      cpc_usd: k.cpc_usd,
      source: k.source,
      context: k.context,
      group_id: k.group_id ? groupMap.get(k.group_id) ?? null : null,
      tier: k.group_id ? k.tier : null,
      saved_by: me.id,
    });
  }
  if (fresh.length) {
    const { error } = await db.from("saved_keywords").insert(fresh);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, keywords: fresh.length, groups });
}
