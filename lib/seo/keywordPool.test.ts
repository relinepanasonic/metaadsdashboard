import test from "node:test";
import assert from "node:assert/strict";
import { filterCandidates, howManyToAdd, isNearDuplicate, needsRefill, rankIdeas, type Candidate } from "./keywordPool";

const c = (keyword: string, volume: number | null = 100, origin: Candidate["origin"] = "related"): Candidate => ({ keyword, volume, difficulty: 20, cpcUsd: 0.1, origin });
const opts = { minVolume: 10, blocklist: ["judi"] };

test("exact duplicate, case and spaces ignored", () => {
  const { keep, rejected } = filterCandidates([c("  Cara Jual di Shopee ")], ["cara jual di shopee"], opts);
  assert.equal(keep.length, 0);
  assert.match(rejected[0].reason, /already saved/);
});
test("near duplicate: stop words and 'cara X' vs 'X'", () => {
  assert.ok(isNearDuplicate("cara jualan di shopee", "jualan shopee"));
  assert.ok(isNearDuplicate("apa itu biaya admin shopee", "biaya admin shopee"));
});
test("word order", () => {
  assert.ok(isNearDuplicate("shopee biaya admin", "biaya admin shopee"));
});
test("singular and plural", () => {
  assert.ok(isNearDuplicate("tips seller shopees", "tips seller shopee"));
  assert.ok(isNearDuplicate("voucher toko-toko", "voucher toko"));
});
test("different topics are not duplicates", () => {
  assert.equal(isNearDuplicate("biaya admin shopee", "cara daftar tiktok shop"), false);
});
test("a candidate that repeats another new candidate is dropped (idempotent within a run)", () => {
  const { keep } = filterCandidates([c("cara naikkan rating toko"), c("naikkan rating toko")], [], opts);
  assert.equal(keep.length, 1);
});
test("low volume rejected, except from Search Console", () => {
  const { keep, rejected } = filterCandidates([c("kata unik satu", 3), c("kata unik dua", 3, "search-console")], [], opts);
  assert.deepEqual(keep.map((k) => k.keyword), ["kata unik dua"]);
  assert.match(rejected[0].reason, /volume/);
});
test("blocklist", () => {
  const { rejected } = filterCandidates([c("judi online shopee")], [], opts);
  assert.match(rejected[0].reason, /blocklist/);
});
test("pool healthy at 21 or more: nothing to add", () => {
  assert.equal(needsRefill(21), false);
  assert.equal(howManyToAdd(21), 0);
  assert.equal(howManyToAdd(300), 0);
});
test("pool below 21 tops up toward 60, capped at 40", () => {
  assert.equal(needsRefill(20), true);
  assert.equal(howManyToAdd(20), 40);
  assert.equal(howManyToAdd(0), 40);
});
test("autopilot order: missing numbers are neutral, not zero", () => {
  const rows = [
    { id: "hard", volume: 100, difficulty: 80 },
    { id: "easy", volume: 100, difficulty: 10 },
    { id: "unknown", volume: null, difficulty: null },
    { id: "tiny", volume: 5, difficulty: 10 },
  ];
  const order = rankIdeas(rows).map((r) => r.id);
  assert.equal(order[0], "easy");
  assert.ok(order.indexOf("unknown") < order.indexOf("tiny"), "unknown must not rank below a tiny keyword");
});
