import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { suggestTopics, writeSupport } from "@/lib/services/supportArticle";

export const maxDuration = 300;

// POST { groupId, about, action: "suggest" }  -> 3 topic ideas
// POST { groupId, about, topic }              -> writes that supporting article as a draft
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { groupId?: string; about?: string; topic?: string; action?: "suggest" };
  if (!b.groupId) return NextResponse.json({ ok: false, error: "Missing groupId" }, { status: 400 });
  try {
    if (b.action === "suggest") return NextResponse.json({ ok: true, topics: await suggestTopics(b.groupId, b.about ?? "") });
    const r = await writeSupport(b.groupId, { topic: b.topic, about: b.about, userId: me.id });
    return NextResponse.json({ ok: true, id: r.id, title: r.draft.title });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
