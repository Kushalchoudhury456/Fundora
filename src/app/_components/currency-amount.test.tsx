import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CurrencyAmount } from "./currency-amount";

test("renders USD text while retaining the exact machine-readable decimal", () => {
  assert.equal(
    renderToStaticMarkup(<CurrencyAmount amount="12345.89" />),
    '<data value="12345.89">$12,345.89</data>',
  );
});
