// ============================================================================
// META BUSINESS — every ad account, Page and Instagram account the token can see,
// and which client each ad account belongs to (meta_ad_account_links, 0051).
// The token's System User must be assigned to an asset in Business Settings;
// being in the business portfolio is not enough.
// ============================================================================

import { db } from "@/lib/supabase/db";
import { autoPilotAccounts, isUsable, type AccountLink, type BusinessAdAccount, type LinkMode } from "@/lib/meta/adAccounts";
import { graph, graphAll } from "./instagram";

// The accounts the app used before it listed them itself. Still checked one by one
// when Meta's list leaves them out.
export const ORIGINAL_ACCOUNT_IDS = (process.env.META_AD_ACCOUNT_IDS ||
  "1153490826516966,1577569293165066,1228774344982974,1330160865464929")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const FIELDS = "account_id,name,currency,account_status,business{name}";

interface RawAccount {
  account_id: string;
  name?: string;
  currency?: string;
  account_status?: number;
  business?: { name?: string };
}

const shape = (a: RawAccount): BusinessAdAccount => ({
  id: a.account_id,
  name: a.name || `act_${a.account_id}`,
  business: a.business?.name ?? "",
  currency: a.currency ?? "",
  active: a.account_status === 1,
});

const CACHE_MS = 5 * 60_000;
let cached: { at: number; accounts: BusinessAdAccount[] } | null = null;

export async function listAdAccounts(fresh = false): Promise<BusinessAdAccount[]> {
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.accounts;
  let complete = true;
  const listed = await graphAll<RawAccount>("/me/adaccounts", { fields: FIELDS }).then(
    (rows) => rows.map(shape),
    (err) => {
      if (fresh) throw err; // the Meta Business screen shows why
      complete = false; // the ads pages carry on with the original accounts
      return [] as BusinessAdAccount[];
    }
  );
  const have = new Set(listed.map((a) => a.id));
  const rest = await Promise.all(
    ORIGINAL_ACCOUNT_IDS.filter((id) => !have.has(id)).map((id) =>
      graph<RawAccount>(`/act_${id}`, { fields: FIELDS }).then(shape, () => null) // no longer readable
    )
  );
  const accounts = [...listed, ...rest.filter((a): a is BusinessAdAccount => a !== null)];
  if (complete) cached = { at: Date.now(), accounts };
  return accounts;
}

const tableMissing = (message: string) => /meta_ad_account_links|does not exist|schema cache/i.test(message);

export async function loadAccountLinks(): Promise<{ links: Map<string, AccountLink>; needsMigration: boolean }> {
  const links = new Map<string, AccountLink>();
  if (!db) return { links, needsMigration: false };
  const { data, error } = await db.from("meta_ad_account_links").select("ad_account_id,mode,client_id,clients(name)");
  if (error) {
    if (tableMissing(error.message)) return { links, needsMigration: true };
    throw new Error(error.message);
  }
  for (const r of data ?? []) {
    const rel = r.clients as unknown as { name: string } | { name: string }[] | null;
    const clientName = (Array.isArray(rel) ? rel[0]?.name : rel?.name) ?? null;
    links.set(r.ad_account_id, { adAccountId: r.ad_account_id, mode: r.mode as LinkMode, clientId: r.client_id, clientName });
  }
  return { links, needsMigration: false };
}

export async function usableAdAccounts(): Promise<BusinessAdAccount[]> {
  const [accounts, { links }] = await Promise.all([listAdAccounts(), loadAccountLinks()]);
  return accounts.filter((a) => isUsable(a, links));
}

export async function usableAccountIds(): Promise<string[]> {
  return (await usableAdAccounts()).map((a) => a.id);
}

export async function autoPilotAccountIds(): Promise<string[]> {
  const [accounts, { links }] = await Promise.all([listAdAccounts(), loadAccountLinks()]);
  return autoPilotAccounts(accounts.filter((a) => isUsable(a, links)).map((a) => a.id), links, ORIGINAL_ACCOUNT_IDS);
}

export interface BusinessPage {
  id: string;
  name: string;
  instagram: { id: string; username: string } | null;
}

export async function listPages(): Promise<BusinessPage[]> {
  const rows = await graphAll<{ id: string; name: string; instagram_business_account?: { id: string; username?: string } }>("/me/accounts", {
    fields: "id,name,instagram_business_account{id,username}",
  });
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    instagram: p.instagram_business_account ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username ?? "" } : null,
  }));
}
