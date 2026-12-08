import assert from "node:assert/strict";
import { test } from "node:test";
import { formatUsdCurrency } from "./currency";

test("formats USD with a symbol, grouping, and exactly two decimals", () => {
  assert.equal(formatUsdCurrency("12345.89"), "$12,345.89");
  assert.equal(formatUsdCurrency("125000.4"), "$125,000.40");
});

test("formats zero and large decimal strings without floating-point conversion", () => {
  assert.equal(formatUsdCurrency("0.00"), "$0.00");
  assert.equal(
    formatUsdCurrency("12345678901234567890.23"),
    "$12,345,678,901,234,567,890.23",
  );
  assert.equal(formatUsdCurrency("9999999999.99"), "$9,999,999,999.99");
});

test("rounds extra fractional digits using exact decimal string digits", () => {
  assert.equal(formatUsdCurrency("7.125"), "$7.13");
  assert.equal(formatUsdCurrency("1.004"), "$1.00");
});

test("rejects values that are not plain decimal strings", () => {
  assert.throws(() => formatUsdCurrency("1,000.00"), RangeError);
  assert.throws(() => formatUsdCurrency("1e3"), RangeError);
});
