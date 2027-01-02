import { test } from "node:test";
import assert from "node:assert/strict";
import { accountsForClient, autoPilotAccounts, campaignClient, isUsable, type AccountLink, type BusinessAdAccount } from "./adAccounts";

const account = (o: Partial<BusinessAdAccount> = {}): BusinessAdAccount => ({ id: "1", name: "A", business: "", currency: "IDR", active: true, ...o });
const link = (o: Partial<AccountLink> = {}): AccountLink => ({ adAccountId: "1", mode: "client", clientId: "c", clientName: "Toko A", ...o });
const byName = (n: string) => (n.includes("occo") ? "Occo" : "Unassigned");

test("a new Rupiah account is used without any setup", () => {
  assert.equal(isUsable(account(), new Map()), true);
});

test("accounts in another currency or set to Don't use are left out", () => {
  assert.equal(isUsable(account({ currency: "USD" }), new Map()), false);
  assert.equal(isUsable(account(), new Map([["1", link({ mode: "ignore", clientId: null, clientName: null })]])), false);
});

test("Auto-Pilot skips accounts nobody has linked yet", () => {
  assert.deepEqual(autoPilotAccounts(["1", "2", "3"], new Map([["2", link({ adAccountId: "2" })]]), ["1"]), ["1", "2"]);
});

test("campaign client: by hand, then the account's client, then the name", () => {
  const base = { campaignId: "9", campaignName: "occo promo", overrides: new Map<string, string>(), link: link(), byName };
  assert.equal(campaignClient({ ...base, overrides: new Map([["9", "Manual"]]) }), "Manual");
  assert.equal(campaignClient(base), "Toko A");
  assert.equal(campaignClient({ ...base, link: undefined }), "Occo");
});

test("a shared account still goes by campaign name", () => {
  const shared = link({ mode: "shared", clientId: null, clientName: null });
  assert.equal(campaignClient({ campaignId: "9", campaignName: "occo promo", overrides: new Map(), link: shared, byName }), "Occo");
});

test("the ad account list follows the workspace", () => {
  const list = [{ id: "1", client: "Rotoplas" }, { id: "2", client: null }, { id: "3", client: "Proone" }];
  assert.deepEqual(accountsForClient(list, "Rotoplas").map((a) => a.id), ["1", "2"]);
  assert.deepEqual(accountsForClient(list, null).map((a) => a.id), ["1", "2", "3"]);
});
