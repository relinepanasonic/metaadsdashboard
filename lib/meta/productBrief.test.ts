import assert from "node:assert/strict";
import { test } from "node:test";
import { briefForCampaign, briefRow, briefTargets, campaignName, cleanPlan, targetForAd, unknownNumbers, type BriefNumbers } from "./productBrief";

const workshop: BriefNumbers = { price_idr: 99_000, margin_pct: 80, closing_rate_pct: 10, sell_by: "whatsapp", custom_target_idr: 0, daily_budget_idr: 50_000 };

test("targets come from price, margin and closing rate", () => {
  const t = briefTargets(workshop)!;
  assert.equal(t.breakEven, 7920);
  assert.equal(t.perChat, 4752); // 60% of break-even, so 40% of the profit is kept
  assert.equal(t.perSale, 47_520);
  assert.equal(t.target, t.perChat);
  assert.equal(t.roas, 2.08);
  assert.equal(t.budget, "good");
  assert.equal(briefTargets({ ...workshop, price_idr: 0 }), null);
});

test("a typed target wins, and is flagged when it loses money", () => {
  const t = briefTargets({ ...workshop, custom_target_idr: 5000 })!;
  assert.equal(t.target, 5000);
  assert.equal(t.perSale, 50_000);
  assert.deepEqual(t.month, { results: 300, sales: 30, adSpend: 1_500_000, revenue: 2_970_000, profit: 876_000 });
  assert.equal(t.losesMoney, false);
  assert.equal(briefTargets({ ...workshop, custom_target_idr: 8000 })!.losesMoney, true);
});

test("a website product is judged per sale", () => {
  const t = briefTargets({ ...workshop, sell_by: "website" })!;
  assert.equal(t.target, 47_520);
  assert.equal(t.breakEven, 79_200);
  assert.equal(t.budget, "low");
  assert.equal(briefTargets({ ...workshop, daily_budget_idr: 20_000 })!.budget, "slow");
  assert.equal(briefTargets({ ...workshop, daily_budget_idr: 0 })!.budget, "none");
});

test("an ad gets the chat or the sale target by what it brings", () => {
  assert.deepEqual(targetForAd(workshop, "WA Chats"), { target_cpa_idr: 4752, min_roas: 2.08 });
  assert.deepEqual(targetForAd(workshop, "Purchases"), { target_cpa_idr: 47_520, min_roas: 2.08 });
});

test("campaigns find their product by hand or by name", () => {
  const a = { name: "Workshop", campaign_ids: ["7"] };
  const b = { name: "Jasa Iklan", campaign_ids: [] as string[] };
  assert.equal(briefForCampaign([a, b], "9", campaignName({ client_name: "Proone", name: "Jasa Iklan", sell_by: "whatsapp" })), b);
  assert.equal(briefForCampaign([a, b], "7", "Proone | Jasa Iklan | WA Chat"), a); // by hand wins
  assert.equal(briefForCampaign([a, b], "9", "Workshop"), null); // not our naming, so no guess
  assert.equal(briefForCampaign([a, b], "9", "Proone | Workshop Gratis | WA Chat"), null);
});

test("numbers the brief does not have are flagged", () => {
  const brief = { name: "Workshop", price_idr: 99_000, audience: "", problem: "", offer: "12 bab", proof: "300+ klien, ROAS 4,5x", link: "" };
  assert.deepEqual(unknownNumbers("Cuma Rp99.000 atau 99 ribu, 99rb. 12 bab, 300+ klien, ROAS 4,5x. Ikuti 3 langkah.", brief), []);
  assert.deepEqual(unknownNumbers("Omzet naik 5x, hemat 30%, 1.000 alumni, untung 2 juta", brief), ["5x", "30%", "1.000", "2 juta"]);
});

test("an AI answer is cleaned, and refused without a usable ad", () => {
  assert.equal(cleanPlan({ ads: [{ angle: "x" }] }, "whatsapp"), null);
  assert.equal(cleanPlan("nonsense", "whatsapp"), null);
  const p = cleanPlan({ ads: [{ primary_text: "Teks", headline: "Judul" }], audience: { age_min: 5, age_max: 99 }, questions: ["?", 3, null] }, "website")!;
  assert.deepEqual([p.audience.age_min, p.audience.age_max, p.audience.locations], [18, 65, "Indonesia"]);
  assert.deepEqual(p.questions, ["?", "3"]);
  assert.equal(p.whatsapp, null);
});

test("a brief needs a name and a price", () => {
  assert.deepEqual(briefRow({ client_id: "c", price_idr: 5 }), { error: "Enter the product or service name." });
  assert.deepEqual(briefRow({ client_id: "c", name: "A" }), { error: "Enter the price." });
  const r = briefRow({ client_id: "c", name: " A | B ", price_idr: "99000", sell_by: "x" });
  assert.ok("row" in r && r.row.name === "A B" && r.row.sell_by === "whatsapp" && r.row.price_idr === 99_000);
});
