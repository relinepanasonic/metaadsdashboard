import assert from "node:assert/strict";
import { test } from "node:test";
import { adResult, DEFAULT_AD_TARGET, diagnoseAd, planAutoPilot, scaleBlock, type AdFacts, type DiagnosedAd, type PastAction, type WorkspaceAdTarget } from "./adRules";

const now = new Date("2027-01-10T02:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const target: WorkspaceAdTarget = { client_id: "c", client_name: "Proone", ...DEFAULT_AD_TARGET, monthly_budget_idr: 10_000_000, max_daily_budget_idr: 200_000 };
const facts = (o: Partial<AdFacts> = {}): AdFacts => {
  const a = {
    id: "ad1", name: "Ad", status: "ACTIVE", effectiveStatus: "ACTIVE", thumbnailUrl: null, createdAt: ago(10), accountId: "1", campaignId: "k1", campaignName: "K",
    campaignObjective: "OUTCOME_ENGAGEMENT", campaignDailyBudget: 0, adsetId: "s1", adsetName: "S", adsetDailyBudget: 100_000, client: "Proone", product: null,
    spend: 0, impressions: 500, reach: 400, frequency: 1.2, clicks: 5, ctr: 1, cpc: 0, results: 0, resultLabel: "WA Chats", judged: true, cpa: 0, revenue: 0, roas: 0,
    videoViews3s: 0, thruPlays: 0, hookRate: null, holdRate: null, ...o,
  };
  return { ...a, cpa: o.cpa ?? (a.results > 0 ? a.spend / a.results : 0) };
};
const ad = (o: Partial<AdFacts> = {}, t = target): DiagnosedAd => ({ ...facts(o), ...diagnoseAd(facts(o), t, now) });
const win = (o: Partial<AdFacts> = {}) => ad({ spend: 150_000, results: 15, ...o });
const budget = { spentThisMonth: 1_000_000, dailyTotal: 100_000, daysLeft: 22 };
const plan = (week: DiagnosedAd[], o: Partial<Parameters<typeof planAutoPilot>[0]> = {}) =>
  planAutoPilot({ week, recent: week, target, budget, paidRoas: 4, log: [], now, ...o });

test("clicks never count as customers", () => {
  const n = { messaging: 0, leads: 0, purchases: 0, clicks: 900 };
  assert.deepEqual(adResult("LANDING_PAGE_VIEWS", undefined, n), { value: 900, label: "Link Clicks", judged: false });
  assert.deepEqual(adResult("CONVERSATIONS", undefined, n), { value: 0, label: "WA Chats", judged: true });
  assert.deepEqual(adResult("OFFSITE_CONVERSIONS", "PURCHASE", n), { value: 0, label: "Purchases", judged: true });
  assert.equal(adResult("OFFSITE_CONVERSIONS", "ADD_TO_CART", n).judged, false);
  assert.deepEqual(adResult("LINK_CLICKS", undefined, { ...n, messaging: 4 }), { value: 4, label: "WA Chats", judged: true });
  const d = ad({ judged: false, resultLabel: "Link Clicks", results: 900, spend: 500_000 });
  assert.equal(d.diagnosis, "clicks_only");
  assert.equal(d.recommendation, null);
});

test("kill only once the bad result is real", () => {
  assert.equal(ad({ spend: 59_000 }).recommendation, null);
  assert.equal(ad({ spend: 60_000 }).recommendation?.type, "PAUSE_AD");
  assert.equal(ad({ spend: 120_000, results: 4 }).recommendation, null); // 30.000 each, but only 4 results
  assert.equal(ad({ spend: 150_000, results: 5 }).recommendation?.type, "PAUSE_AD");
  assert.equal(ad({ spend: 99_000, results: 1 }).recommendation, null);
  assert.equal(ad({ spend: 100_000, results: 1 }).recommendation?.type, "PAUSE_AD");
});

test("expensive results are fine when the sales cover them", () => {
  const d = ad({ spend: 500_000, results: 6, resultLabel: "Purchases", revenue: 2_500_000, roas: 5 });
  assert.equal(d.diagnosis, "winner");
});

test("a winner needs 10 results and 3 days", () => {
  assert.equal(ad({ spend: 90_000, results: 9 }).diagnosisLabel, "Promising");
  assert.equal(win({ createdAt: ago(2) }).diagnosisLabel, "Promising");
  assert.equal(win().recommendation?.proposedBudget, 120_000);
  assert.equal(win({ adsetDailyBudget: 190_000 }).recommendation?.proposedBudget, 200_000); // stops at the daily limit
  assert.equal(win({ adsetDailyBudget: 200_000 }).recommendation, null);
});

test("a tired ad is pointed out, not paused", () => {
  const d = ad({ spend: 100_000, results: 4, frequency: 4 });
  assert.equal(d.diagnosis, "fatigued");
  assert.equal(d.recommendation, null);
});

test("budget limits: every 3 days, per day and per month", () => {
  const raise = (o: Partial<Parameters<typeof scaleBlock>[0]> = {}) => scaleBlock({ objectId: "s1", from: 100_000, to: 120_000, target, budget, log: [], now, ...o });
  const raised = (days: number): PastAction[] => [{ object_id: "s1", action_type: "SCALE_BUDGET", mode: "auto", created_at: ago(days) }];
  assert.equal(raise(), null);
  assert.match(raise({ log: raised(2) })!, /last 3 days/);
  assert.equal(raise({ log: raised(3) }), null);
  assert.match(raise({ to: 210_000 })!, /daily limit/);
  // 1.000.000 + 120.000 x 22 = 3.640.000
  assert.equal(raise({ target: { ...target, monthly_budget_idr: 3_640_000 } }), null);
  assert.match(raise({ target: { ...target, monthly_budget_idr: 3_639_999 } })!, /3\.640\.000/);
});

test("Auto-Pilot pauses bad ads, but not ones that recover or that you restarted", () => {
  const bad = ad({ spend: 200_000 });
  assert.equal(plan([bad]).actions[0].blocked, null);
  assert.match(plan([bad], { recent: [ad({ spend: 30_000, results: 3 })] }).actions[0].blocked!, /back under target/);
  const log: PastAction[] = [{ object_id: "ad1", action_type: "PAUSE_AD", mode: "auto", created_at: ago(2) }];
  assert.match(plan([bad], { log }).actions[0].blocked!, /turned it back on/);
});

test("no results anywhere means broken tracking, so nothing is paused", () => {
  const all = ["a", "b", "c"].map((id) => ad({ id, spend: 200_000 }));
  const p = plan(all);
  assert.match(p.warning!, /Check the pixel/);
  assert.ok(p.actions.every((a) => a.blocked));
  assert.equal(plan([...all, win({ id: "d" })]).warning, null);
});

test("Auto-Pilot raises a budget only with paid sales and a monthly limit", () => {
  assert.equal(plan([win()]).actions[0].blocked, null);
  assert.match(plan([win()], { paidRoas: 0 }).actions[0].blocked!, /No paid sales/);
  assert.match(plan([win()], { target: { ...target, monthly_budget_idr: 0 } }).actions[0].blocked!, /monthly budget limit/);
  assert.match(plan([win()], { recent: [] }).actions[0].blocked!, /last 3 days/);
});

test("each ad is judged on its own product's target", () => {
  const big = { ...target, target_cpa_idr: 60_000 }; // an expensive service
  const service = ad({ id: "svc", spend: 500_000, results: 10 }, big); // 50.000 a chat
  assert.equal(service.diagnosis, "winner");
  assert.equal(ad({ spend: 500_000, results: 10 }).diagnosis, "bleeder"); // the same ad for the cheap product
  assert.equal(plan([service]).actions[0].blocked, null); // 50.000 is fine for the last 3 days too
  assert.match(plan([service], { paidRoas: null }).actions[0].blocked!, /not split by product/);
});

test("raises add up against the monthly limit, and one ad set is raised once", () => {
  const two = [win(), win({ id: "ad2" }), win({ id: "ad3", adsetId: "s2" })];
  const p = plan(two, { target: { ...target, monthly_budget_idr: 3_700_000 } }); // room for one raise only
  assert.deepEqual(p.actions.map((a) => [a.ad.id, a.blocked === null]), [["ad1", true], ["ad3", false]]);
});
