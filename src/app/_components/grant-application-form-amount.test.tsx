import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AmountRequestedInput } from "./grant-application-form";

test("amount input identifies USD and keeps the editable decimal value unformatted", () => {
  const html = renderToStaticMarkup(
    <AmountRequestedInput value="12345.89" />,
  );

  assert.match(html, /<label[^>]*>Amount requested \(USD\)<\/label>/);
  assert.match(html, /<span[^>]*>\$<\/span>/);
  assert.match(html, /<input[^>]*type="text"[^>]*name="amountRequested"/);
  assert.match(html, /value="12345\.89"/);
  assert.doesNotMatch(html, /value="[^"]*[,\\$][^"]*"/);
});
