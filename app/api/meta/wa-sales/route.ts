import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";
import { fetchMetaAdsData } from "@/lib/services/metaAds";
import { usableAccountIds } from "@/lib/services/metaBusiness";
import { isSuccessStage } from "@/lib/waSales/pipeline";

// Every lead is a row now, so a period can hold more than one page of 1000.
async function dealsSince(clientId: string, sinceIso: string) {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; from < 10_000; from += 1000) {
    const { data, error } = await db!
      .from("wa_sales_deals")
      .select("*")
      .eq("client_id", clientId)
      .gte("closed_at", sinceIso)
      .order("closed_at", { ascending: false })
      .order("id")
      .range(from, from + 999);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return { data: rows, error: null };
}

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
      return NextResponse.json({ ok: true, products: [], goal: null, deals: [], adSpend: 0, metaRevenue: 0, waChats: 0, needsMigration: false });
    }

    const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

    const allowedAccounts = hasFullAccess(me.role) ? await usableAccountIds() : me.adAccountIds;
    const [prodRes, goalRes, dealsRes, metaRes] = await Promise.all([
      db.from("client_products").select("*").eq("client_id", clientId).eq("is_active", true).order("created_at", { ascending: false }),
      db.from("client_sales_goals").select("*").eq("client_id", clientId).maybeSingle(),
      dealsSince(clientId, sinceIso),
      fetchMetaAdsData(allowedAccounts, { preset: days <= 7 ? "last_7d" : days <= 14 ? "last_14d" : "last_30d" }, clientName || undefined).catch(() => null),
    ]);

    if (prodRes.error && /client_products|does not exist|schema cache/i.test(prodRes.error.message)) {
      return NextResponse.json({ ok: true, products: [], goal: null, deals: [], adSpend: 0, metaRevenue: 0, waChats: 0, needsMigration: true });
    }

    if (dealsRes.error) return NextResponse.json({ ok: false, error: dealsRes.error.message }, { status: 500 });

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
      metaRevenue: metaRes?.kpis?.revenue ?? 0, // sales Meta itself recorded (pixel or shop)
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
      kind?: "product" | "goal" | "deal" | "apply_to_ad_doctor" | "success_stage";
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
      minRoas?: number; // only for clients who sell without the chatbot
      // success_stage
      successStage?: string;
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

    if (body.kind === "success_stage") {
      if (!isSuccessStage(body.successStage)) return NextResponse.json({ ok: false, error: "Choose a pipeline stage." }, { status: 400 });
      const { data, error } = await db
        .from("client_sales_goals")
        .update({ success_stage: body.successStage, updated_at: new Date().toISOString() })
        .eq("client_id", clientId)
        .select("client_id")
        .maybeSingle();
      if (error) {
        const missing = /success_stage/.test(error.message);
        return NextResponse.json({ ok: false, error: missing ? "Run supabase/migrations/0050_wa_sales_pipeline.sql first." : error.message }, { status: 400 });
      }
      if (!data) return NextResponse.json({ ok: false, error: "This workspace has no WA Sales settings yet. Reload the page." }, { status: 404 });
      return NextResponse.json({ ok: true, successStage: body.successStage });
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
      const roas = body.minRoas === undefined ? null : Number(body.minRoas);
      if (roas !== null && !(roas >= 0.5 && roas <= 100)) {
        return NextResponse.json({ ok: false, error: "Target ROAS must be between 0.5 and 100." }, { status: 400 });
      }
      const { error } = await db
        .from("meta_ad_targets")
        .upsert(
          { client_id: clientId, client_name: clientName, target_cpa_idr: cpa, ...(roas !== null ? { min_roas: roas } : {}), updated_at: new Date().toISOString() },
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
