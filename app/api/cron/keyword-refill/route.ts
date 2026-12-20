import { NextRequest, NextResponse } from "next/server";
import { runWeeklyRefill } from "@/lib/services/keywordRefill";

export const maxDuration = 300;

// Monthly, the 2nd at 03:00 WIB (see vercel.json). Sites marked "live" are topped up; every other site only gets a dry-run report.
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const results = await runWeeklyRefill();
  return NextResponse.json({ ok: true, results: results.map((r) => ({ site: r.site, mode: r.mode, status: r.status, unusedBefore: r.unusedBefore, added: r.added.length, message: r.message })) });
}
