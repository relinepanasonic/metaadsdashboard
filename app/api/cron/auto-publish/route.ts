import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { publishSavedKeyword, PublishError } from "@/lib/services/publishKeyword";
import { runAllAutopilots } from "@/lib/services/autopilot";
import { runRadarAgent } from "@/lib/services/radar";
import { runMaintenance } from "@/lib/services/mediaArchive";
import { runNetworkWarmupCron } from "@/lib/services/networkWarmup";
import { runMetaAutoRulesCron } from "@/lib/services/metaAdDoctor";

export const maxDuration = 300;

// Runs daily at 02:00 UTC / 09:00 WIB (see vercel.json; Hobby plan allows daily crons only). For every site with an auto-publish cadence
// set, publishes the oldest approved post once enough time has passed since
// that site's last auto-publish — a fixed-cadence drip, FIFO per site.
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!db) return NextResponse.json({ ok: true, results: [] });
  const startedAt = Date.now();

  // Meta Ads Auto-Pilot (only where auto_execute = true) starts first, so a slow job below can never cut it short.
  const metaRulesRun = runMetaAutoRulesCron().catch((e) => [{ client: "meta-rules", executed: 0, actions: [String(e)] }]);

  // The daily autopilot (one blog post + one Threads post a day, where switched on) runs first.
  const autopilot = await runAllAutopilots().catch((e) => [{ key: "autopilot", ok: false, message: String(e) }]);

  const { data: sites, error } = await db
    .from("search_console_sites")
    .select("id,label,publish_cadence_per_week,last_auto_published_at")
    .gt("publish_cadence_per_week", 0);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const results: { site: string; published?: string; skipped?: string; error?: string }[] = [];

  for (const site of sites ?? []) {
    const gapDays = Math.floor(7 / site.publish_cadence_per_week);
    // 1h grace so a daily cron that lands a few minutes early still counts as due.
    const dueAt = site.last_auto_published_at
      ? new Date(new Date(site.last_auto_published_at).getTime() + (gapDays * 24 - 1) * 3600_000)
      : new Date(0);
    // Never more than the chosen number in any 7 days, however the article was published.
    const { count: thisWeek } = await db
      .from("saved_keywords")
      .select("id", { count: "exact", head: true })
      .eq("site_id", site.id)
      .eq("status", "published")
      .gt("published_at", new Date(Date.now() - (7 * 24 - 1) * 3600_000).toISOString());
    if ((thisWeek ?? 0) >= site.publish_cadence_per_week) {
      results.push({ site: site.label, skipped: "weekly number already reached" });
      continue;
    }
    if (dueAt > new Date()) {
      results.push({ site: site.label, skipped: `not due until ${dueAt.toISOString()}` });
      continue;
    }

    const { data: next, error: qErr } = await db
      .from("saved_keywords")
      .select("id,keyword")
      .eq("site_id", site.id)
      .eq("status", "approved")
      .order("approved_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (qErr) {
      results.push({ site: site.label, error: qErr.message });
      continue;
    }
    if (!next) {
      results.push({ site: site.label, skipped: "queue empty" });
      continue;
    }

    try {
      const { url } = await publishSavedKeyword(next.id, { trigger: "auto" });
      await db.from("search_console_sites").update({ last_auto_published_at: new Date().toISOString() }).eq("id", site.id);
      results.push({ site: site.label, published: url });
    } catch (err) {
      const message = err instanceof PublishError ? err.message : (err as Error).message;
      results.push({ site: site.label, error: message });
    }
  }

  // Keep Supabase Storage small: copy finished posts' files to Google Drive, delete them, clear abandoned uploads.
  const storage = await runMaintenance(Math.min(120_000, Math.max(20_000, 285_000 - (Date.now() - startedAt) - 120_000))).catch((e) => `Storage maintenance failed: ${e instanceof Error ? e.message : String(e)}`);

  // Daily Auto-Warmup for Backlink Network sites (runs 5 in parallel so all 15 finish well within budget).
  const leftForNetwork = 285_000 - (Date.now() - startedAt);
  const networkWarmup = leftForNetwork > 35_000
    ? await runNetworkWarmupCron({ budgetMs: Math.min(150_000, leftForNetwork - 25_000), concurrency: 5 }).catch((e) => [{ domain: "network", ok: false, error: String(e) }])
    : [];

  const metaRules = await metaRulesRun;

  // The Viral Radar agent (accounts with the weekly agent switched on, once a week each) uses whatever time is left.
  const left = 285_000 - (Date.now() - startedAt);
  const radar = left > 40_000 ? await runRadarAgent({ budgetMs: left - 25_000 }).catch((e) => [{ account: "radar", collected: 0, decoded: 0, brief: false, errors: [String(e)] }]) : [];

  return NextResponse.json({ ok: true, results, autopilot, storage, networkWarmup, metaRules, radar });
}
