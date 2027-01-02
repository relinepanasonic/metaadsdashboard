import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";
import { isUsable } from "@/lib/meta/adAccounts";
import { listAdAccounts, listPages, loadAccountLinks } from "@/lib/services/metaBusiness";

async function requireAdmin() {
  const me = await getCurrentUser();
  return me && hasFullAccess(me.role) ? me : null;
}

// Everything the Meta token can see, with the client each asset is linked to.
export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });

  try {
    // Ads and Pages need different permissions, so one may fail while the other works.
    const [ads, pages, linkData, clients, social] = await Promise.all([
      listAdAccounts(true).then((list) => ({ list, error: "" }), (e: Error) => ({ list: [], error: e.message })),
      listPages().then((list) => ({ list, error: "" }), (e: Error) => ({ list: [], error: e.message })),
      loadAccountLinks(),
      db.from("clients").select("id,name").order("name"),
      db.from("social_accounts").select("platform,external_id,client_id"),
    ]);
    if (clients.error) throw new Error(clients.error.message);
    if (social.error) throw new Error(social.error.message);

    const { links, needsMigration } = linkData;
    const owner = new Map((social.data ?? []).map((s) => [`${s.platform}:${s.external_id}`, s.client_id as string]));

    return NextResponse.json({
      ok: true,
      needsMigration,
      clients: clients.data ?? [],
      adError: ads.error,
      pageError: pages.error,
      adAccounts: ads.list.map((a) => {
        const link = links.get(a.id);
        return { ...a, mode: link?.mode ?? null, clientId: link?.clientId ?? null, used: isUsable(a, links) };
      }),
      pages: pages.list.map((p) => ({
        ...p,
        clientId: owner.get(`facebook:${p.id}`) ?? null,
        instagramClientId: p.instagram ? owner.get(`instagram:${p.instagram.id}`) ?? null : null,
      })),
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}

// Link an ad account: to one client, as shared, or as not used. An empty mode clears it.
export async function POST(req: NextRequest) {
  const me = await requireAdmin();
  if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as { adAccountId?: string; mode?: string; clientId?: string };
  const id = (body.adAccountId ?? "").trim();
  if (!/^\d+$/.test(id)) return NextResponse.json({ ok: false, error: "Invalid ad account" }, { status: 400 });

  if (!body.mode) {
    const { error } = await db.from("meta_ad_account_links").delete().eq("ad_account_id", id);
    return error ? NextResponse.json({ ok: false, error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
  }
  if (!["client", "shared", "ignore"].includes(body.mode) || (body.mode === "client" && !body.clientId)) {
    return NextResponse.json({ ok: false, error: "Choose a client, Shared or Don't use" }, { status: 400 });
  }

  const { error } = await db.from("meta_ad_account_links").upsert(
    {
      ad_account_id: id,
      mode: body.mode,
      client_id: body.mode === "client" ? body.clientId : null,
      updated_by: me.username,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "ad_account_id" }
  );
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
