import assert from "node:assert/strict";
import { test } from "node:test";
import { formatIDR, moneyDigits } from "./format";

test("Rupiah is written in full with thousands separators", () => {
  assert.equal(formatIDR(4500000), "Rp 4,500,000");
  assert.equal(formatIDR(0), "Rp 0");
  assert.equal(formatIDR(1234567.8), "Rp 1,234,568");
});

test("a money box keeps digits only, whichever separator is used", () => {
  for (const t of ["4500000", "4,500,000", "Rp 4.500.000", "04500000"]) assert.equal(moneyDigits(t), "4500000");
  assert.equal(moneyDigits(""), "");
  assert.equal(moneyDigits("0"), "0");
});

test("deleting a digit works, and pasted cents are dropped", () => {
  assert.equal(moneyDigits("4,500,00"), "450000"); // one digit deleted from 4,500,000
  assert.equal(moneyDigits("4,500,000.00", true), "4500000");
  assert.equal(moneyDigits("4.500.000,00", true), "4500000");
  assert.equal(moneyDigits("4.500.000", true), "4500000");
});
