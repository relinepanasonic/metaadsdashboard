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
  const body = (await req.json().catch(() => ({}))) as { focus?: boolean; targetUrl?: string | null };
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
  if (!Object.keys(fields).length) return NextResponse.json({ ok: false, error: "Nothing to update" }, { status: 400 });

  const { error } = await db.from("saved_keywords").update(fields).eq("id", id);
  if (error) {
    const missing = /focus|target_url|focused_at/i.test(error.message);
    return NextResponse.json({ ok: false, error: missing ? "Run migration 0041_focus_keywords.sql in Supabase first." : error.message, needsMigration: missing }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
