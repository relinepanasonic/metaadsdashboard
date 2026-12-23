import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/db";

import type { Role } from "./roles";
export type { Role };

export interface AppUser {
  id: string;
  username: string;
  email: string;
  role: Role;
  clientName: string | null; // set when role === 'client'
  adAccountIds: string[]; // set when role === 'advertiser'
}

// Founder + Superadmin both get unrestricted access. Founder additionally
// cannot be deleted or password-reset by anyone but themselves — enforced
// wherever a mutation targets another user (see /api/users routes).
export function hasFullAccess(role: Role): boolean {
  return role === "founder" || role === "superadmin";
}

// Resolves the logged-in Supabase Auth user into our app_users row + scope.
// Returns null if not logged in or not yet provisioned in app_users.
export async function getCurrentUser(): Promise<AppUser | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  // Temporary-password sessions get no access until the password is changed.
  if (user.user_metadata?.must_change_password) return null;
  // The session client only proves who is signed in; the tables are closed to it.
  if (!db) return null;

  const { data: row } = await db
    .from("app_users")
    .select("id,username,email,role,client_name")
    .eq("id", user.id)
    .single();

  if (!row) return null;

  let adAccountIds: string[] = [];
  if (row.role === "advertiser") {
    const { data: assigned } = await db
      .from("advertiser_accounts")
      .select("ad_account_id")
      .eq("user_id", row.id);
    adAccountIds = (assigned ?? []).map((a) => a.ad_account_id);
  }

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role as Role,
    clientName: row.client_name,
    adAccountIds,
  };
}
