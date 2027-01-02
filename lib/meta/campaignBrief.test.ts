import assert from "node:assert/strict";
import { test } from "node:test";
import { adsetParams, campaignParams, createProblems, creativeParams, findTemplate, firstMonthCost, keepMedia, notCopied, readTemplate, runDays, TEMPLATE } from "./campaignBrief";
import { briefTargets, withPlan, type AdPlan } from "./productBrief";

const today = "2027-01-02";
const read = (change: Record<string, unknown> = {}) => readTemplate({ ...findTemplate(TEMPLATE)!, name: "Workshop 21 Jan", ...change });
const ok = (change: Record<string, unknown> = {}) => { const r = read(change); assert.ok("brief" in r, JSON.stringify(r)); return r.brief; };
const error = (change: Record<string, unknown>) => { const r = read(change); return "error" in r ? r.error : ""; };
const ready = (change: Record<string, unknown> = {}) => {
  const b = ok(change);
  const media = { kind: "video" as const, id: "77", label: "v", account_id: "1" };
  return { ...b.row, client_name: "Proone", setup: { ...b.setup, account_id: "1", page_id: "9", instagram_id: "8" }, plan: { ...b.plan, ads: b.plan.ads.map((a) => ({ ...a, media })) } };
};
const quiet = { spentThisMonth: 0, dailyTotal: 0, daysLeft: 30 };
const limits = { monthly: 1_500_000, maxDaily: 50_000, budget: quiet };

test("the template itself reads back, also inside a chat answer", () => {
  const b = ok();
  assert.deepEqual([b.row.name, b.row.price_idr, b.row.custom_target_idr, b.setup.start], ["Workshop 21 Jan", 99_000, 5000, "2027-01-11"]);
  assert.ok(findTemplate("Here it is:\n```json\n" + TEMPLATE + "\n```\nDone!"));
  assert.equal(findTemplate("Please make a campaign for my shop"), null);
  assert.equal(findTemplate('{"ads": ['), null);
});

test("amounts written as text still read right", () => {
  const b = ok({ price_idr: "Rp 99.000", closing_rate_pct: "7,5%", daily_budget_idr: "50.000" });
  assert.deepEqual([b.row.price_idr, b.row.closing_rate_pct, b.row.daily_budget_idr], [99_000, 7.5, 50_000]);
});

test("a wrong brief says what is wrong", () => {
  assert.match(error({ price_idr: 0, ads: [] }), /price_idr, ads/);
  assert.match(error({ start: "11 Jan" }), /start/);
  assert.match(error({ end: "2027-02-30" }), /end/);
  const a = { name: "X", primary_text: "a", headline: "b" };
  assert.match(error({ ads: [a, { ...a, name: "x" }] }), /same name/);
});

test("a copied ad that was changed is caught", () => {
  const { plan } = ok({ ads: [{ name: "A", primary_text: "Baris satu\n\nBaris dua", headline: "Judul" }] });
  assert.deepEqual(notCopied(plan, "Headline: **Judul**\nText: Baris satu\nBaris dua"), []);
  assert.deepEqual(notCopied(plan, "Judul. Baris satu, baris dua"), ["A"]);
});

test("a new version keeps the attached media by ad name", () => {
  const before = ready().plan;
  assert.equal(keepMedia(ok().plan, before).ads[0].media?.id, "77");
  assert.equal(keepMedia(ok({ ads: [{ name: "Other", primary_text: "a", headline: "b" }] }).plan, before).ads[0].media, null);
});

test("ready only when everything is there", () => {
  assert.deepEqual(createProblems(ready(), limits, today), []);
  const bare = ok();
  const p = createProblems({ ...bare.row, setup: bare.setup, plan: bare.plan }, limits, today).join(" ");
  assert.match(p, /ad account.*Page.*video or image/);
  const open = ready({ ads: [{ name: "A", primary_text: "Mulai [tanggal]", headline: "b" }] });
  assert.match(createProblems(open, limits, today).join(), /\[tanggal\]/);
  assert.match(createProblems({ ...ready(), setup: { ...ready().setup, account_id: "2" } }, limits, today).join(), /another ad account/);
});

test("the client's budget limits hold", () => {
  assert.match(createProblems(ready({ daily_budget_idr: 60_000 }), limits, today).join(), /limit of Rp 50\.000/);
  assert.match(createProblems(ready({ daily_budget_idr: 10_000 }), limits, today).join(), /at least/);
  assert.equal(firstMonthCost(50_000, "2027-01-11", "2027-01-21", today), 550_000);
  assert.equal(firstMonthCost(50_000, "", "", today), 1_500_000);
  assert.equal(firstMonthCost(50_000, "2027-01-30", "2027-02-10", today), 100_000);
  const busy = { ...limits, budget: { spentThisMonth: 960_000, dailyTotal: 0, daysLeft: 30 } };
  assert.match(createProblems(ready(), busy, today).join(), /1\.510\.000/);
  assert.match(createProblems(ready(), { ...limits, budget: null }, today).join(), /Could not read/);
});

test("the forecast follows the campaign's dates", () => {
  assert.deepEqual([runDays("2027-01-11", "2027-01-21", today), runDays("", "", today), runDays("2027-01-11", "2027-06-01", today)], [11, 30, 30]);
  assert.equal(briefTargets(ready(), 11)!.month.results, 110);
});

test("a brief from before the template still works", () => {
  const old = { ads: [{ angle: "a", primary_text: "Teks", headline: "Judul" }], whatsapp: { ready_message: "Halo" } };
  const b = withPlan({ sell_by: "whatsapp", plan: old as unknown as AdPlan });
  assert.deepEqual([b.plan!.ads[0].name, b.plan!.ads[0].media, b.plan!.whatsapp!.greeting], ["Ad 1", null, ""]);
  assert.equal(keepMedia(ok().plan, b.plan).ads.length, 1);
  assert.equal(withPlan({ sell_by: "whatsapp", plan: null }).plan, null);
});

test("Meta gets a paused WhatsApp campaign", () => {
  const b = ready();
  assert.equal(campaignParams(b).status, "PAUSED");
  assert.equal(campaignParams(b).name, "Proone | Workshop 21 Jan | WA Chat");
  const s = adsetParams(b, "5", { countries: ["ID"] }, today);
  assert.deepEqual([s.optimization_goal, s.destination_type, s.daily_budget, s.start_time, s.end_time], ["CONVERSATIONS", "WHATSAPP", "50000", "2027-01-11T00:00:00+0700", "2027-01-21T23:59:00+0700"]);
  assert.deepEqual(JSON.parse(s.targeting).age_range, [21, 55]);
  assert.equal(adsetParams(b, "5", {}, "2027-01-12").start_time, undefined); // started already: runs when switched on
});

test("an ad carries its text, media and ready-made message", () => {
  const b = ready();
  const make = (withMessage: boolean, kind: "video" | "image" = "video") =>
    JSON.parse(creativeParams({ ad: { ...b.plan.ads[0], media: { ...b.plan.ads[0].media!, kind } }, label: "L", pageId: "9", instagramId: "8", thumbnail: "https://t", whatsapp: b.plan.whatsapp, withMessage }).object_story_spec);
  const v = make(true);
  assert.deepEqual([v.page_id, v.instagram_user_id, v.video_data.video_id, v.video_data.call_to_action.type], ["9", "8", "77", "WHATSAPP_MESSAGE"]);
  assert.equal(JSON.parse(v.video_data.page_welcome_message).text_format.message.autofill_message.content, "what the customer sends");
  assert.equal(make(false).video_data.page_welcome_message, undefined);
  assert.equal(make(true, "image").link_data.image_hash, "77");
});
