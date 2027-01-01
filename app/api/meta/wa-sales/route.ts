import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";
import { fetchMetaAdsData } from "@/lib/services/metaAds";
import { ACCOUNT_IDS } from "@/lib/services/metaCampaigns";

async function requireStaff() {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return null;
  return me;
}

export async function GET(req: NextRequest) {
  try {
    const me = await requireStaff();
    if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    if (!db) return NextResponse.json({ ok: false, error: "Database not configured" }, { status: 500 });

    const sp = req.nextUrl.searchParams;
    const clientId = (sp.get("clientId") ?? "").trim();
    const clientName = (sp.get("clientName") ?? "").trim();
    const days = Math.min(90, Math.max(7, Number(sp.get("days") ?? 30)));

    if (!clientId) {
      return NextResponse.json({ ok: true, products: [], goal: null, deals: [], adSpend: 0, waChats: 0, needsMigration: false });
    }

    const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

    const allowedAccounts = hasFullAccess(me.role) ? ACCOUNT_IDS : me.adAccountIds;
    const [prodRes, goalRes, dealsRes, metaRes] = await Promise.all([
      db.from("client_products").select("*").eq("client_id", clientId).eq("is_active", true).order("created_at", { ascending: false }),
      db.from("client_sales_goals").select("*").eq("client_id", clientId).maybeSingle(),
      db.from("wa_sales_deals").select("*").eq("client_id", clientId).gte("closed_at", sinceIso).order("closed_at", { ascending: false }).limit(200),
      fetchMetaAdsData(allowedAccounts, { preset: days <= 7 ? "last_7d" : days <= 14 ? "last_14d" : "last_30d" }, clientName || undefined).catch(() => null),
    ]);

    if (prodRes.error && /client_products|does not exist|schema cache/i.test(prodRes.error.message)) {
      return NextResponse.json({ ok: true, products: [], goal: null, deals: [], adSpend: 0, waChats: 0, needsMigration: true });
    }

    // Ensure every workspace has a goal row (with an auto-generated webhook_secret ready to copy)
    let goal = goalRes.data;
    if (!goal && !goalRes.error) {
      const { data: created } = await db
        .from("client_sales_goals")
        .insert({ client_id: clientId, client_name: clientName })
        .select("*")
        .single();
      goal = created ?? null;
    }

    return NextResponse.json({
      ok: true,
      needsMigration: false,
      products: prodRes.data ?? [],
      goal,
      deals: dealsRes.data ?? [],
      adSpend: metaRes?.kpis?.totalSpend ?? 0,
      waChats: metaRes?.kpis?.leads ?? 0,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "Failed to load WA Sales" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireStaff();
    if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    if (!db) return NextResponse.json({ ok: false, error: "Database not configured" }, { status: 500 });

    const body = (await req.json().catch(() => ({}))) as {
      kind?: "product" | "goal" | "deal" | "apply_to_ad_doctor";
      clientId?: string;
      clientName?: string;
      // product
      name?: string;
      sku?: string;
      priceIdr?: number;
      marginPct?: number;
      // goal
      monthlyRevenueIdr?: number;
      estClosingRatePct?: number;
      estAovIdr?: number;
      estMarginPct?: number;
      // deal
      productId?: string | null;
      productName?: string;
      quantity?: number;
      amountIdr?: number;
      customerName?: string;
      customerPhone?: string;
      status?: "lead" | "quoted" | "closed" | "lost";
      adRef?: string;
      notes?: string;
      // apply_to_ad_doctor
      targetCpaIdr?: number;
    };

    const clientId = (body.clientId ?? "").trim();
    const clientName = (body.clientName ?? "").trim();
    if (!clientId) return NextResponse.json({ ok: false, error: "Missing workspace clientId" }, { status: 400 });

    if (body.kind === "product") {
      const name = (body.name ?? "").trim();
      const price = Math.max(0, Number(body.priceIdr) || 0);
      if (!name || price <= 0) return NextResponse.json({ ok: false, error: "Enter a product name and price." }, { status: 400 });
      const { data, error } = await db
        .from("client_products")
        .insert({
          client_id: clientId,
          name,
          sku: (body.sku ?? "").trim() || null,
          price_idr: price,
          margin_pct: Math.min(95, Math.max(1, Number(body.marginPct) || 35)),
        })
        .select("*")
        .single();
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, product: data });
    }

    if (body.kind === "goal") {
      const { data, error } = await db
        .from("client_sales_goals")
        .upsert(
          {
            client_id: clientId,
            client_name: clientName,
            monthly_revenue_idr: Math.max(0, Number(body.monthlyRevenueIdr) || 0),
            est_closing_rate_pct: Math.min(100, Math.max(0.5, Number(body.estClosingRatePct) || 12)),
            est_aov_idr: Math.max(0, Number(body.estAovIdr) || 0),
            est_margin_pct: Math.min(95, Math.max(1, Number(body.estMarginPct) || 35)),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "client_id" }
        )
        .select("*")
        .single();
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, goal: data });
    }

    if (body.kind === "deal") {
      const qty = Math.max(1, Math.round(Number(body.quantity) || 1));
      const amount = Math.max(0, Number(body.amountIdr) || 0);
      const productName = (body.productName ?? "").trim() || "WhatsApp Order";
      const { data, error } = await db
        .from("wa_sales_deals")
        .insert({
          client_id: clientId,
          client_name: clientName,
          source: "manual",
          product_id: body.productId || null,
          product_name: productName,
          quantity: qty,
          amount_idr: amount,
          customer_name: (body.customerName ?? "").trim() || null,
          customer_phone: (body.customerPhone ?? "").trim() || null,
          status: body.status || "closed",
          ad_ref: (body.adRef ?? "").trim() || null,
          notes: (body.notes ?? "").trim() || null,
          closed_at: new Date().toISOString(),
        })
        .select("*")
        .single();
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, deal: data });
    }

    if (body.kind === "apply_to_ad_doctor") {
      const cpa = Math.max(1000, Math.round(Number(body.targetCpaIdr) || 0));
      const { error } = await db
        .from("meta_ad_targets")
        .upsert(
          { client_id: clientId, client_name: clientName, target_cpa_idr: cpa, updated_at: new Date().toISOString() },
          { onConflict: "client_id" }
        );
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, targetCpaIdr: cpa });
    }

    return NextResponse.json({ ok: false, error: "Invalid kind" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "Request failed" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const me = await requireStaff();
    if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    if (!db) return NextResponse.json({ ok: false, error: "Database not configured" }, { status: 500 });

    const kind = req.nextUrl.searchParams.get("kind");
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ ok: false, error: "Missing id" }, { status: 400 });

    if (kind === "product") {
      const { error } = await db.from("client_products").delete().eq("id", id);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    if (kind === "deal") {
      const { error } = await db.from("wa_sales_deals").delete().eq("id", id);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Invalid kind" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "Delete failed" }, { status: 500 });
  }
}
