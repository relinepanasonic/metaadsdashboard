import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });

  const { id } = await params;
  const { error } = await db.from("saved_keywords").delete().eq("id", id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

// Mark / unmark a focus keyword, and set the page that should rank for it.
// Body: { focus?: boolean, targetUrl?: string | null }
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });

  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { focus?: boolean; targetUrl?: string | null; groupId?: string | null; tier?: 1 | 2 | 3 | null };
  const fields: Record<string, unknown> = {};
  if (typeof body.focus === "boolean") {
    fields.focus = body.focus;
    fields.focused_at = body.focus ? new Date().toISOString() : null;
  }
  if (body.targetUrl !== undefined) {
    const t = (body.targetUrl ?? "").trim();
    if (t && !/^https?:\/\/\S+$/i.test(t)) return NextResponse.json({ ok: false, error: "Target page must be a full URL starting with https://" }, { status: 400 });
    fields.target_url = t || null;
  }
  // Placing a keyword in a group (or taking it out) also switches tracking on/off.
  if (body.groupId !== undefined || body.tier !== undefined) {
    const inGroup = Boolean(body.groupId) && (body.tier === 1 || body.tier === 2 || body.tier === 3);
    fields.group_id = inGroup ? body.groupId : null;
    fields.tier = inGroup ? body.tier : null;
    fields.focus = inGroup;
    fields.focused_at = inGroup ? new Date().toISOString() : null;
    if (inGroup && db) {
      const g = await db.from("keyword_groups").select("target_url").eq("id", body.groupId as string).maybeSingle();
      if (g.data?.target_url) fields.target_url = g.data.target_url;
      // only one Priority 1 per group: the previous one becomes a Priority 2
      if (body.tier === 1) await db.from("saved_keywords").update({ tier: 2 }).eq("group_id", body.groupId as string).eq("tier", 1).neq("id", id);
    }
  }
  if (!Object.keys(fields).length) return NextResponse.json({ ok: false, error: "Nothing to update" }, { status: 400 });

  const { error } = await db.from("saved_keywords").update(fields).eq("id", id);
  if (error) {
    const missing = /focus|target_url|focused_at|group_id|tier/i.test(error.message);
    return NextResponse.json({ ok: false, error: missing ? "Run migrations 0041 and 0044 in the Supabase SQL Editor first." : error.message, needsMigration: missing }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
