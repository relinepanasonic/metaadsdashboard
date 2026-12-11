import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { getClientScope } from "@/lib/auth/scope";

const MISSING = "Run migration 0044_keyword_priorities.sql in the Supabase SQL Editor first.";
const isMissing = (m: string) => /keyword_groups|group_id|tier/i.test(m);

export async function GET(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: true, groups: [] });
  const siteId = req.nextUrl.searchParams.get("siteId");
  if (!siteId) return NextResponse.json({ ok: false, error: "Missing ?siteId=" }, { status: 400 });
  if (me.role === "client" && !(await getClientScope(me)).siteIds.includes(siteId)) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const { data, error } = await db.from("keyword_groups").select("id,name,target_url,created_at").eq("site_id", siteId).order("created_at", { ascending: true });
  if (error) return NextResponse.json({ ok: isMissing(error.message), groups: [], needsMigration: isMissing(error.message), error: isMissing(error.message) ? MISSING : error.message }, { status: isMissing(error.message) ? 200 : 500 });
  return NextResponse.json({ ok: true, groups: data ?? [] });
}

// POST { siteId, name, targetUrl? } -> a new, empty group.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
  const b = (await req.json().catch(() => ({}))) as { siteId?: string; name?: string; targetUrl?: string };
  if (!b.siteId) return NextResponse.json({ ok: false, error: "Missing siteId" }, { status: 400 });
  const t = (b.targetUrl ?? "").trim();
  if (t && !/^https?:\/\/\S+$/i.test(t)) return NextResponse.json({ ok: false, error: "The page must be a full URL starting with https://" }, { status: 400 });
  const { data, error } = await db.from("keyword_groups").insert({ site_id: b.siteId, name: (b.name ?? "").trim() || "New group", target_url: t || null }).select("id,name,target_url,created_at").single();
  if (error) return NextResponse.json({ ok: false, error: isMissing(error.message) ? MISSING : error.message, needsMigration: isMissing(error.message) }, { status: 500 });
  return NextResponse.json({ ok: true, group: data });
}
