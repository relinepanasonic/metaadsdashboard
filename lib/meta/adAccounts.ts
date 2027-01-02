// Rules for Meta ad accounts: which ones the app uses, and whose campaigns they hold.
// Pure functions, so they can be tested without Meta or the database.

export type LinkMode = "client" | "shared" | "ignore";

export interface AccountLink {
  adAccountId: string;
  mode: LinkMode;
  clientId: string | null;
  clientName: string | null;
}

export interface BusinessAdAccount {
  id: string; // without "act_"
  name: string;
  business: string;
  currency: string;
  active: boolean;
}

export const APP_CURRENCY = "IDR";

// Every total in the app is in Rupiah, so an account in another currency would corrupt the sums.
export function isUsable(account: BusinessAdAccount, links: Map<string, AccountLink>): boolean {
  return account.currency === APP_CURRENCY && links.get(account.id)?.mode !== "ignore";
}

// Auto-Pilot pauses ads and raises budgets on its own, so it only works in accounts someone has
// linked, or that the app already used before accounts were listed automatically.
export function autoPilotAccounts(usableIds: string[], links: Map<string, AccountLink>, original: string[]): string[] {
  return usableIds.filter((id) => links.has(id) || original.includes(id));
}

// The ad account list follows the workspace: its own accounts, plus shared and not yet linked ones.
export function accountsForClient<T extends { client?: string | null }>(accounts: T[], client: string | null): T[] {
  return client ? accounts.filter((a) => !a.client || a.client === client) : accounts;
}

// Whose campaign is it? Set by hand on the campaign first, then the account's client, then the campaign name.
export function campaignClient(opts: {
  campaignId: string;
  campaignName: string;
  overrides: Map<string, string>;
  link: AccountLink | undefined;
  byName: (name: string) => string;
}): string {
  const manual = opts.overrides.get(opts.campaignId);
  if (manual) return manual;
  if (opts.link?.mode === "client" && opts.link.clientName) return opts.link.clientName;
  return opts.byName(opts.campaignName);
}
