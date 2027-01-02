import test from "node:test";
import assert from "node:assert/strict";
import { cleanReached, isFromAd, mergeReached, pipelineNumbers, reachedAt, SUCCESS_STAGES, PIPELINE, type PipelineDeal } from "./pipeline";

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T00:00:00.000Z`;
const deal = (o: Partial<PipelineDeal>): PipelineDeal => ({ status: "lead", amount_idr: 1000, ad_ref: null, closed_at: day(20), ...o });
const opts = { successStage: "Invoice", since: new Date(day(10)), adSpend: 1000, waChats: 10 };

test("every dropdown choice is a real pipeline stage", () => {
  for (const s of SUCCESS_STAGES) assert.ok((PIPELINE as readonly string[]).includes(s), s);
});

test("a lead that skipped a stage still passed it", () => {
  const d = deal({ stage: "Invoice", reached: { Lead: day(1), Negotiation: day(11), Invoice: day(15) } });
  assert.equal(reachedAt(d, "Meeting Booked"), day(11));
  assert.equal(reachedAt(d, "Invoice"), day(15));
  assert.equal(reachedAt(d, "Deal"), null);
});

test("a lost lead keeps the meeting it had", () => {
  const d = deal({ status: "lost", stage: "Lost", reached: { Lead: day(1), "Meeting Booked": day(12) } });
  assert.equal(reachedAt(d, "Meeting Booked"), day(12));
  assert.equal(reachedAt(d, "Invoice"), null);
});

test("deals typed in by hand count by their status", () => {
  assert.equal(reachedAt(deal({ status: "closed" }), "Invoice"), day(20));
  assert.equal(reachedAt(deal({ status: "quoted" }), "Invoice"), null);
  assert.equal(reachedAt(deal({ status: "lost" }), "Qualified"), null);
});

test("merge keeps the first time of a sales stage and lets a deleted invoice go", () => {
  const before = { Lead: day(1), "Meeting Booked": day(3), Invoice: day(5), Deal: day(6) };
  assert.deepEqual(mergeReached(before, { Lead: day(1), "Meeting Booked": day(9), Negotiation: day(7) }), { Lead: day(1), "Meeting Booked": day(3), Negotiation: day(7) });
});

test("rubbish from outside is dropped", () => {
  assert.deepEqual(cleanReached({ Lead: "nope", Hacked: day(1), Deal: 5, Invoice: day(2) }), { Invoice: day(2) });
  assert.deepEqual(cleanReached(["Lead"]), {});
  assert.deepEqual(cleanReached(null), {});
});

test("numbers: success from the invoice, ROAS from paid deals only", () => {
  const n = pipelineNumbers([
    deal({ status: "quoted", stage: "Invoice", amount_idr: "3000", reached: { Invoice: day(12) } }),
    deal({ status: "closed", stage: "Deal", amount_idr: 2000, closed_at: day(14), reached: { Invoice: day(11), Deal: day(14) } }),
    deal({ status: "lead", stage: "Warm", reached: { Warm: day(12) } }),
    deal({ status: "quoted", stage: "Invoice", reached: { Invoice: day(2) } }),            // before the period
  ], opts);
  assert.equal(n.successCount, 2);
  assert.equal(n.costPerSuccess, 500);
  assert.equal(n.successRate, 20);
  assert.equal(n.invoicedRoas, 5);
  assert.equal(n.closedCount, 1);
  assert.equal(n.roas, 2);
});

test("the choice changes the successes, never the ROAS", () => {
  const deals = [deal({ status: "lead", stage: "Meeting Booked", reached: { "Meeting Booked": day(12) } })];
  const n = pipelineNumbers(deals, { ...opts, successStage: "Meeting Booked" });
  assert.equal(n.successCount, 1);
  assert.equal(n.roas, 0);
  assert.equal(n.invoicedValue, 0);
});

test("no spend and no chats: zeros, not infinity", () => {
  const n = pipelineNumbers([deal({ status: "closed" })], { ...opts, adSpend: 0, waChats: 0 });
  assert.deepEqual([n.costPerSuccess, n.roas, n.invoicedRoas, n.successRate, n.closingRate], [0, 0, 0, 0, 0]);
});

test("from an ad: the recognised channel or a REF tag", () => {
  assert.equal(isFromAd(deal({ lead_channel: "meta_ads" })), true);
  assert.equal(isFromAd(deal({ ad_ref: "REF-A1" })), true);
  assert.equal(isFromAd(deal({ lead_channel: "google_ads" })), false);
});
