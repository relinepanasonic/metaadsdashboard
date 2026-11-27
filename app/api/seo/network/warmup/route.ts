import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { publishWarmupArticle, runNetworkWarmupCron } from "@/lib/services/networkWarmup";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { siteId?: string; force?: boolean };

  if (body.siteId) {
    const result = await publishWarmupArticle(body.siteId);
    return NextResponse.json({ ok: result.ok, result, error: result.error });
  }

  const results = await runNetworkWarmupCron({ budgetMs: 240_000, force: Boolean(body.force) });
  return NextResponse.json({ ok: true, results });
}
