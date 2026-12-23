import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";

// Assign (or clear) a campaign's client. Upserts campaign_clients.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
  if (me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });

  const { campaignId, accountId, clientName } = await req.json();
  if (!campaignId || !accountId) {
    return NextResponse.json({ ok: false, error: "Missing campaignId or accountId" }, { status: 400 });
  }

  // Admins only touch their own ad accounts, including the account an existing override belongs to.
  if (me.role === "advertiser") {
    const { data: existing, error: readError } = await db.from("campaign_clients").select("ad_account_id").eq("campaign_id", campaignId).maybeSingle();
    if (readError) return NextResponse.json({ ok: false, error: readError.message }, { status: 500 });
    if (!me.adAccountIds.includes(accountId) || (existing && !me.adAccountIds.includes(existing.ad_account_id))) {
      return NextResponse.json({ ok: false, error: "You don't have access to this ad account." }, { status: 403 });
    }
  }

  // Empty clientName => remove the override.
  if (!clientName) {
    const { error } = await db.from("campaign_clients").delete().eq("campaign_id", campaignId);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const { error } = await db.from("campaign_clients").upsert(
    { campaign_id: campaignId, ad_account_id: accountId, client_name: clientName, updated_at: new Date().toISOString() },
    { onConflict: "campaign_id" }
  );
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  // Make sure the client exists in the roster.
  await db.from("clients").upsert({ name: clientName }, { onConflict: "name" });

  return NextResponse.json({ ok: true });
}
