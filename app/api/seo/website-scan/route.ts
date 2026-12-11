import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { scanWebsite } from "@/lib/services/websiteScan";

export const maxDuration = 60;

// POST { input } -> what we can read about a website from its address alone. Read-only.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const { input } = (await req.json().catch(() => ({}))) as { input?: string };
  if (!input || !input.trim()) return NextResponse.json({ ok: false, error: "Type the website address first." }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, scan: await scanWebsite(input) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
