import { NextRequest, NextResponse } from "next/server";
import { getUnifiedDashboardData, type Platform } from "@/lib/services/dashboard";
import { usableAccountIds } from "@/lib/services/metaBusiness";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";
import { resolveGoogleCustomers } from "@/lib/services/googleAdsStats";

export async function GET(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
  if (me.role === "client") {
    return NextResponse.json({ ok: false, error: "Use /api/meta/my-campaigns" }, { status: 403 });
  }

  const permitted = hasFullAccess(me.role) ? await usableAccountIds() : me.adAccountIds;

  // Optional ?accounts=id1,id2 narrows the permitted set further (e.g. a
  // Business filter on the frontend). Anything outside `permitted` is dropped.
  const requested = req.nextUrl.searchParams.get("accounts");
  const accountIds = requested
    ? requested.split(",").map((s) => s.trim()).filter((id) => permitted.includes(id))
    : permitted;

  const since = req.nextUrl.searchParams.get("since") ?? undefined;
  const until = req.nextUrl.searchParams.get("until") ?? undefined;
  const preset = req.nextUrl.searchParams.get("date_preset") ?? undefined;
  const clientFilter = req.nextUrl.searchParams.get("client") ?? undefined;
  const platform = (req.nextUrl.searchParams.get("platform") as Platform | null) ?? "both";

  // Google Ads accounts are linked per brand (Clients page). Advertisers stay
  // Meta-only until they get per-brand assignments.
  const googleCustomerIds = hasFullAccess(me.role) ? await resolveGoogleCustomers(clientFilter) : [];

  try {
    const data = await getUnifiedDashboardData({
      accountIds,
      range: { since, until, preset },
      clientFilter,
      platform,
      googleCustomerIds,
    });
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 500 }
    );
  }
}
