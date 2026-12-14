// Moves a website up the publishing stages on its own: 2 a week, then 3, then 5.
// It only moves up, one step at a time, and only when Google is indexing what is already out.
// A stage picked by hand (topic "manual" on the blog setting) is left alone.
import { db } from "@/lib/supabase/db";
import { SEARCH_CONSOLE_CONFIGURED, inspectUrl, indexState, resolveProperty } from "./searchConsole";

const DAY = 86_400_000;

export async function advanceStage(siteId: string): Promise<void> {
  if (!db) return;
  const [{ data: site }, { data: first }] = await Promise.all([
    db.from("search_console_sites").select("domain,site_url,publish_cadence_per_week").eq("id", siteId).maybeSingle(),
    db.from("saved_keywords").select("published_at").eq("site_id", siteId).eq("status", "published").not("published_at", "is", null).order("published_at", { ascending: true }).limit(1).maybeSingle(),
  ]);
  if (!site) return;
  const cadence = Number(site.publish_cadence_per_week) || 0;
  const set = (n: number) => db!.from("search_console_sites").update({ publish_cadence_per_week: n }).eq("id", siteId);
  if (cadence === 0) {
    await set(2);
    return;
  }
  if (!first?.published_at || cadence >= 5) return;
  const age = Date.now() - Date.parse(first.published_at as string);
  const next = cadence < 3 && age >= 30 * DAY ? 3 : cadence >= 3 && age >= 60 * DAY ? 5 : 0;
  if (!next || !SEARCH_CONSOLE_CONFIGURED) return;

  // Articles younger than a week have not had a fair chance to be indexed yet.
  const { data: rows } = await db
    .from("saved_keywords")
    .select("published_url")
    .eq("site_id", siteId)
    .eq("status", "published")
    .not("published_url", "is", null)
    .lt("published_at", new Date(Date.now() - 7 * DAY).toISOString())
    .order("published_at", { ascending: false })
    .limit(10);
  if (!rows || rows.length < 3) return;
  const property = (site.site_url as string | null) || (await resolveProperty(String(site.domain).split("/")[0]));
  if (!property) return;
  const states = await Promise.all(rows.map((r) => inspectUrl(property, r.published_url as string).then(indexState).catch(() => "other")));
  if (states.filter((s) => s === "indexed").length / states.length >= 0.7) await set(next);
}
