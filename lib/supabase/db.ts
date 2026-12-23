// Server-only data client using the service role key. It bypasses row level security, so every
// caller must check who is asking (see lib/auth) before reading or writing.
// No session is ever kept here: don't call auth.signUp / signInWithPassword on it.
import "server-only";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const SUPABASE_READY = Boolean(url && serviceKey);

export const db = SUPABASE_READY
  ? createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;
