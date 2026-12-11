import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { fetchKeywordOverview } from "@/lib/services/dataforseo";

// POST { keywords: string[] } -> exact volume / difficulty / CPC / intent for each.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const { keywords } = (await req.json().catch(() => ({}))) as { keywords?: string[] };
  if (!Array.isArray(keywords) || !keywords.length) return NextResponse.json({ ok: false, error: "No keywords" }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, keywords: await fetchKeywordOverview(keywords) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
