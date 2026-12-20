import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { refillStatus, runWeeklyRefill } from "@/lib/services/keywordRefill";

export const maxDuration = 300;

async function staff() {
  const me = await getCurrentUser();
  return me && me.role !== "client" ? me : null;
}

export async function GET() {
  if (!(await staff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  try {
    return NextResponse.json({ ok: true, sites: await refillStatus() });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e), needsMigration: true }, { status: 200 });
  }
}

// POST { siteId, dryRun? } -> runs the refill for one website now.
export async function POST(req: NextRequest) {
  if (!(await staff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { siteId?: string; dryRun?: boolean };
  if (!b.siteId) return NextResponse.json({ ok: false, error: "Pick a website." }, { status: 400 });
  const [r] = await runWeeklyRefill({ siteId: b.siteId, dryRun: Boolean(b.dryRun), force: true });
  if (!r) return NextResponse.json({ ok: false, error: "This website has no blog autopilot switched on." }, { status: 400 });
  return NextResponse.json({ ok: r.status !== "error", report: { ...r, rejected: r.rejected.slice(0, 200) } });
}
