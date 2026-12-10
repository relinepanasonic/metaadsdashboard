import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { canManageRole, invitableRoles, isRole, ROLE_LABEL } from "@/lib/auth/roles";

// List invites the current user is allowed to see.
export async function GET() {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: true, invites: [] });

  // You only see invites for levels below your own.
  const { data, error } = await db
    .from("invites")
    .select("token,role,client_name,ad_account_ids,label,status,created_at,expires_at")
    .in("role", invitableRoles(me.role))
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, invites: data });
}

// Create a new invite link. Superadmin can invite advertiser or client.
// Advertiser can only invite client (scoped implicitly — advertisers manage
// clients under their own accounts, enforced by UI + client-name picker).
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });

  const { role, clientName, adAccountIds, label } = await req.json();

  if (role === "founder") {
    return NextResponse.json({ ok: false, error: "Founder cannot be invited — it's assigned directly." }, { status: 403 });
  }
  if (!isRole(role) || !canManageRole(me.role, role)) {
    return NextResponse.json({ ok: false, error: `A ${ROLE_LABEL[me.role]} cannot invite that level. You can invite levels below your own.` }, { status: 403 });
  }
  if (role === "client" && !clientName) {
    return NextResponse.json({ ok: false, error: "clientName is required for client invites." }, { status: 400 });
  }
  if (role === "advertiser" && (!adAccountIds || adAccountIds.length === 0)) {
    return NextResponse.json({ ok: false, error: "Pick at least one ad account for an Admin invite." }, { status: 400 });
  }

  const { data, error } = await db
    .from("invites")
    .insert({
      role,
      client_name: role === "client" ? clientName : null,
      ad_account_ids: role === "advertiser" ? adAccountIds : null,
      label: label || null,
      created_by: me.id,
    })
    .select("token")
    .single();

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, token: data.token });
}
