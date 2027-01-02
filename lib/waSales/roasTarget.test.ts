import assert from "node:assert/strict";
import { test } from "node:test";
import { roasPlan } from "./roasTarget";

const base = { revenueGoal: 50_000_000, orderValue: 250_000, marginPct: 40, customRoas: 0 };

test("the automatic target keeps 40% of the gross profit", () => {
  const p = roasPlan(base);
  assert.equal(p.breakEvenRoas, 2.5);
  assert.equal(p.targetRoas, 4.17); // 1 / (40% x 60%), rounded up
  assert.equal(p.ordersNeeded, 200);
  assert.equal(p.maxAdSpend, 11_990_408);
  assert.equal(p.maxCostPerOrder, 59_952);
  assert.equal(p.losesMoney, false);
});

test("a typed target is used, and flagged when it loses money", () => {
  const good = roasPlan({ ...base, customRoas: 5 });
  assert.deepEqual([good.targetRoas, good.maxAdSpend, good.maxCostPerOrder, good.losesMoney], [5, 10_000_000, 50_000, false]);
  assert.equal(roasPlan({ ...base, customRoas: 2 }).losesMoney, true);
  assert.equal(roasPlan({ ...base, customRoas: 2.5 }).losesMoney, false);
});

test("an unknown order value gives no cost per order", () => {
  const p = roasPlan({ ...base, orderValue: 0 });
  assert.deepEqual([p.ordersNeeded, p.maxCostPerOrder], [0, 0]);
});
