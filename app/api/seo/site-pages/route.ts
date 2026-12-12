import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { fetchSitePages } from "@/lib/services/sitePages";

export const maxDuration = 30;

// GET ?siteId= -> the website's own pages from its sitemap (for the "page that should rank" dropdown).
export async function GET(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const siteId = req.nextUrl.searchParams.get("siteId");
  if (!db || !siteId) return NextResponse.json({ ok: true, pages: [] });
  const { data } = await db.from("search_console_sites").select("domain").eq("id", siteId).maybeSingle();
  if (!data?.domain) return NextResponse.json({ ok: true, pages: [] });
  return NextResponse.json({ ok: true, pages: await fetchSitePages(data.domain as string) });
}
