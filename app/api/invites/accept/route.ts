import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";

export async function POST(req: NextRequest) {
  if (!db) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });

  const { token, username, email, password } = await req.json();
  if (!token || !username || !email || !password) {
    return NextResponse.json({ ok: false, error: "Missing fields" }, { status: 400 });
  }

  const { data: invite, error: inviteErr } = await db
    .from("invites")
    .select("*")
    .eq("token", token)
    .single();

  if (inviteErr || !invite) return NextResponse.json({ ok: false, error: "Invite not found." }, { status: 404 });
  if (invite.status !== "pending") return NextResponse.json({ ok: false, error: `This invite has been ${invite.status}.` }, { status: 410 });
  if (new Date(invite.expires_at) < new Date()) return NextResponse.json({ ok: false, error: "This invite link has expired." }, { status: 410 });

  if (String(password).length < 8) {
    return NextResponse.json({ ok: false, error: "Password must be at least 8 characters." }, { status: 400 });
  }

  // Admin API: works with public signup turned off, and leaves no session on the shared client.
  const { data: created, error: createError } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (createError || !created.user) {
    return NextResponse.json({ ok: false, error: createError?.message ?? "Sign up failed" }, { status: 400 });
  }

  const userId = created.user.id;

  const { error: insertError } = await db.from("app_users").insert({
    id: userId,
    username,
    email,
    role: invite.role,
    client_name: invite.role === "client" ? invite.client_name : null,
  });
  if (insertError) {
    await db.auth.admin.deleteUser(userId);
    return NextResponse.json({ ok: false, error: insertError.message }, { status: 500 });
  }

  if (invite.role === "advertiser" && invite.ad_account_ids?.length) {
    await db.from("advertiser_accounts").insert(
      invite.ad_account_ids.map((id: string) => ({ user_id: userId, ad_account_id: id }))
    );
  }

  await db
    .from("invites")
    .update({ status: "completed", completed_user_id: userId })
    .eq("token", token);

  return NextResponse.json({ ok: true, requiresEmailConfirm: false });
}
