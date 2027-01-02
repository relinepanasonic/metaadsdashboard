import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser, hasFullAccess, type AppUser } from "@/lib/auth/currentUser";
import { createProblems, findTemplate, keepMedia, notCopied, readTemplate } from "@/lib/meta/campaignBrief";
import { briefForCampaign, cleanPlan, withPlan, type AdMedia, type ProductBrief } from "@/lib/meta/productBrief";
import { fetchBudgetStatus, fetchClientCampaigns } from "@/lib/services/metaAdDoctor";
import { usableAccountIds } from "@/lib/services/metaBusiness";
import { accountLibrary, accountsOfClient, createCampaign, pagesForAds, uploadMedia } from "@/lib/services/metaCreate";
import { briefFromText, isMissingTable, loadBriefs } from "@/lib/services/productBriefs";

export const maxDuration = 300; // creating a campaign with several videos

const MIGRATION = "Run supabase/migrations/0054_campaign_brief.sql first.";
const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
const dbError = (message: string) =>
  isMissingTable(message) ? fail("Run supabase/migrations/0053_product_briefs.sql first.")
  : /'?(setup|created|creating_at)'? .*(column|schema cache)|column .*(setup|created|creating_at)/i.test(message) ? fail(MIGRATION)
  : /product_briefs_client_name_idx/.test(message) ? fail("This workspace already has a brief with that name.")
  : fail(message, 500);

async function requireStaff() {
  const me = await getCurrentUser();
  return me && me.role !== "client" ? me : null;
}
const ownAccounts = (me: AppUser) => (hasFullAccess(me.role) ? null : me.adAccountIds);

async function oneBrief(id: unknown, clientId: unknown): Promise<ProductBrief | null> {
  if (!/^[0-9a-f-]{36}$/i.test(String(id)) || !clientId) return null;
  const { data, error } = await db!.from("product_briefs").select("*").eq("id", String(id)).eq("client_id", String(clientId)).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? withPlan(data as ProductBrief) : null;
}

// The name comes from the database: the budget check and the campaign name both depend on it.
async function clientNameOf(clientId: string): Promise<string> {
  const { data } = await db!.from("clients").select("name").eq("id", clientId).maybeSingle();
  return (data?.name as string | undefined) ?? "";
}

// The workspace's briefs; ?campaigns=1 its campaigns; ?options=1 the ad accounts, Pages and existing videos.
export async function GET(req: NextRequest) {
  const me = await requireStaff();
  if (!me) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const sp = req.nextUrl.searchParams;
  const clientId = (sp.get("clientId") ?? "").trim();
  const clientName = (sp.get("clientName") ?? "").trim();
  if (!clientId) return fail("Choose a workspace first.");

  try {
    if (sp.get("options")) {
      const [accounts, pages, pagesOfClient] = await Promise.all([
        accountsOfClient(clientId, ownAccounts(me)),
        pagesForAds(),
        db.from("social_accounts").select("external_id").eq("platform", "facebook").eq("client_id", clientId),
      ]);
      const accountId = accounts.find((a) => a.id === sp.get("account"))?.id ?? accounts[0]?.id ?? "";
      const { library, pageId } = accountId ? await accountLibrary(accountId) : { library: [], pageId: "" };
      const own = (pagesOfClient.data ?? []).map((r) => r.external_id as string);
      const suggested = pages.find((p) => p.id === pageId) ?? pages.find((p) => own.includes(p.id));
      return NextResponse.json({ ok: true, accounts, accountId, pages, library, pageId: suggested?.id ?? "" });
    }

    const { briefs, needsMigration } = await loadBriefs(clientId);
    if (sp.get("campaigns")) {
      if (!clientName) return fail("Missing workspace name.");
      const list = await fetchClientCampaigns(ownAccounts(me) ?? (await usableAccountIds()), clientName);
      return NextResponse.json({ ok: true, campaigns: list.map((c) => ({ ...c, briefId: briefForCampaign(briefs, c.id, c.name)?.id ?? null })) });
    }
    return NextResponse.json({ ok: true, needsMigration: needsMigration || briefs.some((b) => b.setup === undefined), briefs });
  } catch (e) {
    return fail((e as Error).message, 500);
  }
}

// Reads a pasted brief and saves it. The same name again updates that brief.
async function importBrief(text: string, clientId: string) {
  const clientName = await clientNameOf(clientId);
  if (!clientName) return fail("This workspace no longer exists.", 404);
  if (text.length < 30) return fail("Paste the whole Campaign Brief first.");
  if (text.length > 60_000) return fail("This text is too long for a Campaign Brief.");

  let json = findTemplate(text);
  const usedAi = !json;
  if (!json) json = findTemplate(await briefFromText(text));
  if (!json) return fail("This does not look like a Campaign Brief. Use “Copy the template for AI” to see what it needs.");
  const read = readTemplate(json);
  if ("error" in read) return fail(read.error);
  const { brief } = read;
  if (brief.client && brief.client.toLowerCase() !== clientName.toLowerCase()) return fail(`This brief is for ${brief.client}, but the workspace is ${clientName}. Switch the workspace, or change "client".`);
  if (usedAi) {
    const changed = notCopied(brief.plan, text);
    if (changed.length > 0) return fail(`The text of ${changed.join(", ")} could not be copied exactly. Paste the brief in the template instead.`);
  }

  const { briefs } = await loadBriefs(clientId);
  const old = briefs.find((b) => b.name.toLowerCase() === brief.row.name.toLowerCase());
  if (old?.created?.tried) return fail(`"${old.name}" is already in Meta. Give the new brief another name.`);
  const now = new Date().toISOString();
  const row = {
    ...brief.row, client_id: clientId, client_name: clientName, problem: "", proof: "", link: "",
    plan: keepMedia(brief.plan, old?.plan ?? null), plan_at: now, updated_at: now, approved_at: null, approved_by: null,
    setup: { ...(old?.setup ?? {}), ...brief.setup },
  };
  const res = old
    ? await db!.from("product_briefs").update(row).eq("id", old.id).select("*").single()
    : await db!.from("product_briefs").insert(row).select("*").single();
  if (res.error) return dbError(res.error.message);
  return NextResponse.json({ ok: true, brief: res.data, usedAi });
}

export async function POST(req: NextRequest) {
  const me = await requireStaff();
  if (!me) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const body = (await req.json().catch(() => ({}))) as {
    kind?: string; id?: string; clientId?: string; text?: string; plan?: unknown; campaignId?: string;
    accountId?: string; pageId?: string; adName?: string; url?: string; fileName?: string; reuse?: { kind?: string; id?: string };
  };
  const clientId = (body.clientId ?? "").trim();

  try {
    if (body.kind === "import") return await importBrief(String(body.text ?? "").trim(), clientId);

    // Which brief a campaign belongs to. An empty id takes the choice away again.
    if (body.kind === "campaign") {
      const campaignId = String(body.campaignId ?? "");
      if (!/^\d+$/.test(campaignId) || !clientId) return fail("Invalid campaign.");
      const { briefs } = await loadBriefs(clientId);
      if (body.id && !briefs.some((b) => b.id === body.id)) return fail("This brief no longer exists. Reload the page.", 404);
      for (const b of briefs) {
        const has = b.campaign_ids.includes(campaignId);
        const want = b.id === body.id;
        if (has === want) continue;
        const campaign_ids = want ? [...b.campaign_ids, campaignId] : b.campaign_ids.filter((c) => c !== campaignId);
        const { error } = await db.from("product_briefs").update({ campaign_ids }).eq("id", b.id);
        if (error) return dbError(error.message);
      }
      return NextResponse.json({ ok: true });
    }

    const brief = await oneBrief(body.id, clientId);
    if (!brief) return fail("This brief no longer exists. Reload the page.", 404);
    if (brief.setup === undefined) return fail(MIGRATION);
    if (brief.created.done_at) return fail("This campaign is already in Meta. Change it in Ads Manager.", 409);

    let change: Record<string, unknown>;
    if (body.kind === "save-plan") {
      const plan = cleanPlan(body.plan, brief.sell_by);
      if (!plan) return fail("Keep at least one ad with a text and a headline.");
      change = { plan: keepMedia(plan, brief.plan) }; // media is only ever set below, where it is checked
    } else if (body.kind === "setup") {
      if (brief.created.campaign_id && (body.accountId !== brief.setup.account_id || body.pageId !== brief.setup.page_id)) return fail("The campaign already exists in Meta, so the ad account and Page cannot change.", 409);
      const [accounts, pages] = await Promise.all([accountsOfClient(clientId, ownAccounts(me)), pagesForAds()]);
      if (!accounts.some((a) => a.id === body.accountId)) return fail("This ad account is not linked to this client (Connections > Meta Business).", 403);
      const page = pages.find((p) => p.id === body.pageId);
      change = { setup: { ...brief.setup, account_id: body.accountId, page_id: page?.id ?? "", instagram_id: page?.instagram?.id ?? "" } };
    } else if (body.kind === "media") {
      const account = brief.setup.account_id ?? "";
      if (!(await accountsOfClient(clientId, ownAccounts(me))).some((a) => a.id === account)) return fail("Choose the ad account first.");
      if (!brief.plan?.ads.some((a) => a.name === body.adName)) return fail("This ad no longer exists. Reload the page.", 404);
      let media: AdMedia | undefined;
      if (body.reuse) {
        media = (await accountLibrary(account)).library.find((l) => l.media.kind === body.reuse!.kind && l.media.id === body.reuse!.id)?.media;
        if (!media) return fail("That ad is no longer in this ad account.", 404);
      } else {
        media = await uploadMedia(account, String(body.url ?? ""), String(body.fileName ?? ""));
      }
      // Read again: an upload takes a while, and another ad's file may have been saved meanwhile.
      const fresh = (await oneBrief(body.id, clientId)) ?? brief;
      change = { plan: { ...fresh.plan, ads: fresh.plan!.ads.map((a) => (a.name === body.adName ? { ...a, media } : a)) } };
    } else if (body.kind === "create") {
      return await create(brief, me);
    } else {
      return fail("Invalid kind");
    }
    const { data, error } = await db.from("product_briefs").update(change).eq("id", brief.id).select("*").single();
    if (error) return dbError(error.message);
    return NextResponse.json({ ok: true, brief: data });
  } catch (e) {
    return dbError((e as Error).message);
  }
}

async function create(brief: ProductBrief, me: AppUser) {
  const clientName = await clientNameOf(brief.client_id);
  const account = brief.setup.account_id ?? "";
  if (!clientName || !(await accountsOfClient(brief.client_id, ownAccounts(me))).some((a) => a.id === account)) return fail("Choose an ad account that is linked to this client.", 403);
  const { data: rules, error: rulesError } = await db!.from("meta_ad_targets").select("monthly_budget_idr,max_daily_budget_idr").eq("client_id", brief.client_id).maybeSingle();
  if (rulesError) return fail(rulesError.message, 500);
  const problems = createProblems(brief, {
    monthly: Number(rules?.monthly_budget_idr) || 0,
    maxDaily: Number(rules?.max_daily_budget_idr) || 0,
    budget: await fetchBudgetStatus(await usableAccountIds(), clientName).catch(() => null),
  });
  if (problems.length > 0) return fail(problems.join(" "));

  // One at a time: the row is claimed in a single step, and a claim older than the time limit is dead.
  const now = new Date();
  const { data: claim, error } = await db!
    .from("product_briefs")
    .update({ creating_at: now.toISOString() })
    .eq("id", brief.id)
    .or(`creating_at.is.null,creating_at.lt.${new Date(now.getTime() - 6 * 60_000).toISOString()}`)
    .select("*")
    .maybeSingle();
  if (error) return dbError(error.message);
  if (!claim) return fail("This campaign is being created right now. Wait a moment, then reload the page.", 409);

  let problem = "";
  try {
    await createCampaign({ ...withPlan(claim as ProductBrief), client_name: clientName }, me.username);
  } catch (e) {
    const msg = (e as Error).message;
    problem = /code (10|200|294)\b|permission/i.test(msg) ? `${msg} Check in Meta Business Settings that the system user has full control of the ad account and the Page.` : msg;
  }
  const { data } = await db!.from("product_briefs").update({ creating_at: null }).eq("id", brief.id).select("*").single();
  return NextResponse.json({ ok: !problem, error: problem || undefined, brief: data });
}

export async function DELETE(req: NextRequest) {
  if (!(await requireStaff())) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const sp = req.nextUrl.searchParams;
  const { error } = await db.from("product_briefs").delete().eq("id", sp.get("id") ?? "").eq("client_id", sp.get("clientId") ?? "");
  return error ? dbError(error.message) : NextResponse.json({ ok: true });
}
