import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";

// PATCH { name?, targetUrl? } — the target page is shared with every keyword in the group.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { name?: string; targetUrl?: string | null };
  const fields: Record<string, unknown> = {};
  if (typeof b.name === "string" && b.name.trim()) fields.name = b.name.trim();
  if (b.targetUrl !== undefined) {
    const t = (b.targetUrl ?? "").trim();
    if (t && !/^https?:\/\/\S+$/i.test(t)) return NextResponse.json({ ok: false, error: "The page must be a full URL starting with https://" }, { status: 400 });
    fields.target_url = t || null;
  }
  if (!Object.keys(fields).length) return NextResponse.json({ ok: false, error: "Nothing to update" }, { status: 400 });
  const { error } = await db.from("keyword_groups").update(fields).eq("id", id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if ("target_url" in fields) await db.from("saved_keywords").update({ target_url: fields.target_url }).eq("group_id", id);
  return NextResponse.json({ ok: true });
}

// DELETE — the group goes; its keywords return to the shortlist (no longer tracked).
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
  const { id } = await params;
  await db.from("saved_keywords").update({ group_id: null, tier: null, focus: false, focused_at: null }).eq("group_id", id);
  const { error } = await db.from("keyword_groups").delete().eq("id", id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
