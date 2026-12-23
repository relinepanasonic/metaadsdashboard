import { NextResponse } from "next/server";
import { fetchMetaAdsData } from "@/lib/services/metaAds";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";

export async function GET() {
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
  if (!hasFullAccess(me.role)) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });

  try {
    const data = await fetchMetaAdsData();
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 500 }
    );
  }
}
