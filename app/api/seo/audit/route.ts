import { NextRequest, NextResponse } from "next/server";
// The signed-in user's own connection, so the table's "staff only" rule applies.
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { auditSite } from "@/lib/services/siteAudit";

export const maxDuration = 300;

const staff = async () => { const me = await getCurrentUser(); return me && me.role !== "client" ? me : null; };
const forbidden = () => NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
const needsTable = "Laporan belum tersimpan: jalankan supabase/migrations/0047_site_audits.sql.";

// GET ?clientId -> saved audits of this workspace. GET ?id -> one full report.
export async function GET(req: NextRequest) {
  if (!(await staff())) return forbidden();
  const db = await createClient();
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const { data } = await db.from("site_audits").select("report").eq("id", id).maybeSingle();
    return NextResponse.json(data ? { ok: true, audit: data.report } : { ok: false, error: "Not found" });
  }
  const clientId = req.nextUrl.searchParams.get("clientId");
  let q = db.from("site_audits").select("id,domain,score,created_at").order("created_at", { ascending: false }).limit(50);
  q = clientId ? q.eq("client_id", clientId) : q.is("client_id", null);
  const { data, error } = await q;
  return NextResponse.json({ ok: true, audits: data ?? [], warning: error ? needsTable : undefined });
}

// POST { url, clientId } -> run a new audit and save it.
export async function POST(req: NextRequest) {
  const me = await staff();
  if (!me) return forbidden();
  const b = (await req.json().catch(() => ({}))) as { url?: string; clientId?: string };
  try {
    const audit = await auditSite(String(b.url ?? ""));
    let warning: string | undefined = needsTable;
    const db = await createClient();
    const { error } = await db.from("site_audits").insert({ client_id: b.clientId || null, domain: audit.domain, score: audit.score, report: audit, created_by: me.username });
    if (!error) warning = undefined;
    return NextResponse.json({ ok: true, audit, warning });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
