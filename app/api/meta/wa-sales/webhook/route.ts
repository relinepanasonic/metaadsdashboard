import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { isStage, mergeReached } from "@/lib/waSales/pipeline";

// Incoming webhook for "Oli Fefe Chatbot" (or any external WhatsApp sales chatbot).
// Auth: Authorization: Bearer <workspace.webhook_secret>  (or header x-webhook-secret)
//
// GET  /api/meta/wa-sales/webhook  -> returns the workspace's active Product Price Catalog
// POST /api/meta/wa-sales/webhook  -> logs or updates a WA lead / quoted / closed deal (idempotent via external_ref)

interface WebhookPayload {
  external_ref?: string;      // e.g. chatbot order/conversation id (prevents duplicates)
  status?: "lead" | "quoted" | "closed" | "lost";
  customer_name?: string;
  customer_phone?: string;
  product_name?: string;      // matched against client_products if amount_idr is omitted
  sku?: string;
  quantity?: number;
  amount_idr?: number;        // optional: auto-calculated from catalog price * quantity if omitted
  ad_ref?: string;            // optional: [REF-A1] or Meta ad_id detected in WA greeting
  notes?: string;
  closed_at?: string;
  stage?: string;             // exact pipeline stage (see lib/waSales/pipeline.ts)
  reached?: Record<string, string>; // stage -> ISO time it was reached
  lead_channel?: string;      // where the lead came from: meta_ads, google_ads, organic...
}

function readSecret(req: NextRequest): string {
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.replace(/^Bearer\s+/i, "").trim();
  return bearer || (req.headers.get("x-webhook-secret") || "").trim();
}

async function resolveGoalBySecret(secret: string) {
  if (!db || !secret) return null;
  const { data } = await db
    .from("client_sales_goals")
    .select("client_id,client_name,webhook_secret")
    .eq("webhook_secret", secret)
    .maybeSingle();
  return data as { client_id: string; client_name: string; webhook_secret: string } | null;
}

// Lets Oli Fefe Chatbot fetch the latest Product Price Catalog for this workspace.
export async function GET(req: NextRequest) {
  if (!db) return NextResponse.json({ ok: false, error: "Database not configured" }, { status: 500 });
  const goal = await resolveGoalBySecret(readSecret(req));
  if (!goal) return NextResponse.json({ ok: false, error: "Unauthorized: invalid webhook secret" }, { status: 401 });

  const { data: products } = await db
    .from("client_products")
    .select("id,name,sku,price_idr,margin_pct")
    .eq("client_id", goal.client_id)
    .eq("is_active", true)
    .order("name");

  return NextResponse.json({
    ok: true,
    workspace: { id: goal.client_id, name: goal.client_name },
    products: products ?? [],
  });
}

// Receives a lead / quote / closed WA sale from Oli Fefe Chatbot.
export async function POST(req: NextRequest) {
  if (!db) return NextResponse.json({ ok: false, error: "Database not configured" }, { status: 500 });
  const goal = await resolveGoalBySecret(readSecret(req));
  if (!goal) return NextResponse.json({ ok: false, error: "Unauthorized: invalid webhook secret" }, { status: 401 });

  const b = (await req.json().catch(() => null)) as WebhookPayload | null;
  if (!b) return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });

  const status = ["lead", "quoted", "closed", "lost"].includes(b.status ?? "") ? b.status! : "closed";
  const quantity = Math.max(1, Math.round(Number(b.quantity) || 1));

  // Try matching product in catalog by SKU or name so price is auto-filled if chatbot didn't send amount_idr
  let productId: string | null = null;
  let productName = (b.product_name ?? "").trim();
  let amountIdr = Number(b.amount_idr) || 0;

  if (productName || b.sku) {
    const { data: products } = await db
      .from("client_products")
      .select("id,name,sku,price_idr")
      .eq("client_id", goal.client_id)
      .eq("is_active", true);

    const list = (products ?? []) as { id: string; name: string; sku: string | null; price_idr: number }[];
    const match =
      (b.sku ? list.find((p) => (p.sku ?? "").toLowerCase() === b.sku!.trim().toLowerCase()) : null) ||
      (productName ? list.find((p) => p.name.toLowerCase() === productName.toLowerCase() || p.name.toLowerCase().includes(productName.toLowerCase())) : null);

    if (match) {
      productId = match.id;
      productName = match.name;
      if (amountIdr <= 0) amountIdr = Number(match.price_idr) * quantity;
    }
  }

  // The pipeline is only written when the chatbot sends it, so an older sender never wipes it.
  const externalRef = (b.external_ref ?? "").trim() || null;
  let pipeline: { stage?: string; reached?: Record<string, string>; lead_channel?: string } = {};
  if (isStage(b.stage)) {
    let before: unknown = null;
    if (externalRef) {
      const { data, error } = await db.from("wa_sales_deals").select("reached").eq("client_id", goal.client_id).eq("external_ref", externalRef).maybeSingle();
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      before = data?.reached;
    }
    pipeline = { stage: b.stage, reached: mergeReached(before, b.reached) };
  }
  const channel = (b.lead_channel ?? "").trim().slice(0, 40);
  if (channel) pipeline.lead_channel = channel;

  const row = {
    ...pipeline,
    client_id: goal.client_id,
    client_name: goal.client_name,
    external_ref: externalRef,
    source: "chatbot" as const,
    customer_name: (b.customer_name ?? "").trim() || null,
    customer_phone: (b.customer_phone ?? "").trim() || null,
    product_id: productId,
    product_name: productName || "Chatbot Order",
    quantity,
    amount_idr: Math.max(0, amountIdr),
    status,
    ad_ref: (b.ad_ref ?? "").trim() || null,
    notes: (b.notes ?? "").trim() || null,
    closed_at: b.closed_at && !Number.isNaN(Date.parse(b.closed_at)) ? new Date(b.closed_at).toISOString() : new Date().toISOString(),
  };

  const res = row.external_ref
    ? await db.from("wa_sales_deals").upsert(row, { onConflict: "client_id,external_ref" }).select("id,status,amount_idr").single()
    : await db.from("wa_sales_deals").insert(row).select("id,status,amount_idr").single();

  if (res.error) {
    return NextResponse.json({ ok: false, error: res.error.message }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    deal: res.data,
    workspace: goal.client_name,
  });
}
