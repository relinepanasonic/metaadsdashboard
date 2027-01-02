import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";
import { briefForCampaign, briefRow, cleanPlan, type ProductBrief } from "@/lib/meta/productBrief";
import { fetchClientCampaigns } from "@/lib/services/metaAdDoctor";
import { usableAccountIds } from "@/lib/services/metaBusiness";
import { fillBrief, isMissingTable, loadBriefs, writePlan } from "@/lib/services/productBriefs";

export const maxDuration = 180; // the AI writes three ads

const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
const dbError = (message: string) =>
  isMissingTable(message) ? fail("Run supabase/migrations/0053_product_briefs.sql first.")
  : /product_briefs_client_name_idx/.test(message) ? fail("This workspace already has a brief with that name.")
  : fail(message, 500);

async function requireStaff() {
  const me = await getCurrentUser();
  return me && me.role !== "client" ? me : null;
}

async function oneBrief(id: unknown, clientId: unknown): Promise<ProductBrief | null> {
  if (!/^[0-9a-f-]{36}$/i.test(String(id)) || !clientId) return null;
  const { data, error } = await db!.from("product_briefs").select("*").eq("id", String(id)).eq("client_id", String(clientId)).maybeSingle();
  if (error) throw new Error(error.message);
  return data as ProductBrief | null;
}

// The workspace's briefs, or with ?campaigns=1 its campaigns and the product each one sells.
export async function GET(req: NextRequest) {
  const me = await requireStaff();
  if (!me) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const sp = req.nextUrl.searchParams;
  const clientId = (sp.get("clientId") ?? "").trim();
  const clientName = (sp.get("clientName") ?? "").trim();
  if (!clientId) return fail("Choose a workspace first.");

  try {
    const { briefs, needsMigration } = await loadBriefs(clientId);
    if (sp.get("campaigns")) {
      if (!clientName) return fail("Missing workspace name.");
      const accounts = hasFullAccess(me.role) ? await usableAccountIds() : me.adAccountIds;
      const list = await fetchClientCampaigns(accounts, clientName);
      return NextResponse.json({ ok: true, campaigns: list.map((c) => ({ ...c, briefId: briefForCampaign(briefs, c.id, c.name)?.id ?? null })) });
    }
    const [products, goal] = await Promise.all([
      db.from("client_products").select("name,price_idr,margin_pct").eq("client_id", clientId).eq("is_active", true).order("name"),
      db.from("client_sales_goals").select("est_closing_rate_pct,est_margin_pct").eq("client_id", clientId).maybeSingle(),
    ]);
    return NextResponse.json({
      ok: true, needsMigration, briefs, products: products.data ?? [],
      defaults: { closing: Number(goal.data?.est_closing_rate_pct) || 10, margin: Number(goal.data?.est_margin_pct) || 35 },
    });
  } catch (e) {
    return fail((e as Error).message, 500);
  }
}

// Saves a brief. A changed brief needs a new approval.
export async function PUT(req: NextRequest) {
  if (!(await requireStaff())) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const checked = briefRow(body);
  if ("error" in checked) return fail(checked.error);
  const row = { ...checked.row, approved_at: null, approved_by: null, updated_at: new Date().toISOString() };
  const res = body.id
    ? await db.from("product_briefs").update(row).eq("id", String(body.id)).eq("client_id", row.client_id).select("*").maybeSingle()
    : await db.from("product_briefs").insert(row).select("*").single();
  if (res.error) return dbError(res.error.message);
  if (!res.data) return fail("This brief no longer exists. Reload the page.", 404);
  return NextResponse.json({ ok: true, brief: res.data });
}

export async function POST(req: NextRequest) {
  const me = await requireStaff();
  if (!me) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const body = (await req.json().catch(() => ({}))) as { kind?: string; id?: string; clientId?: string; source?: string; plan?: unknown; approve?: boolean; campaignId?: string };

  try {
    if (body.kind === "fill") {
      const source = (body.source ?? "").trim();
      if (source.length < 10) return fail("Paste a web page link or some notes first.");
      return NextResponse.json({ ok: true, fields: await fillBrief(source) });
    }

    // Which product a campaign sells. An empty id takes the choice away again.
    if (body.kind === "campaign") {
      const campaignId = String(body.campaignId ?? "");
      if (!/^\d+$/.test(campaignId) || !body.clientId) return fail("Invalid campaign.");
      const { briefs } = await loadBriefs(body.clientId);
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

    const brief = await oneBrief(body.id, body.clientId);
    if (!brief) return fail("This brief no longer exists. Reload the page.", 404);

    let change: Record<string, unknown>;
    let provider: string | undefined;
    if (body.kind === "plan") {
      const written = await writePlan(brief);
      provider = written.provider;
      change = { plan: written.plan, plan_at: new Date().toISOString(), approved_at: null, approved_by: null };
    } else if (body.kind === "save-plan") {
      const plan = cleanPlan(body.plan, brief.sell_by);
      if (!plan) return fail("Keep at least one ad with a text and a headline.");
      change = { plan, approved_at: body.approve ? new Date().toISOString() : null, approved_by: body.approve ? me.username : null };
    } else {
      return fail("Invalid kind");
    }
    const { data, error } = await db.from("product_briefs").update(change).eq("id", brief.id).select("*").single();
    if (error) return dbError(error.message);
    return NextResponse.json({ ok: true, brief: data, provider });
  } catch (e) {
    return dbError((e as Error).message);
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await requireStaff())) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const sp = req.nextUrl.searchParams;
  const { error } = await db.from("product_briefs").delete().eq("id", sp.get("id") ?? "").eq("client_id", sp.get("clientId") ?? "");
  return error ? dbError(error.message) : NextResponse.json({ ok: true });
}
