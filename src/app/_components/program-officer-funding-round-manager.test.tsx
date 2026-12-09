import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProgramOfficerFundingRoundManager } from "./program-officer-funding-round-manager";

test("funding round manager exposes independent blind-review controls", () => {
  const markup = renderToStaticMarkup(
    createElement(ProgramOfficerFundingRoundManager, {
      initialRounds: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          name: "2027 Community Grants",
          blindReviewEnabled: false,
          createdAt: "2027-01-01T00:00:00.000Z",
        },
      ],
    }),
  );

  assert.match(markup, /Enable Blind Review \/ Anonymize Applicant and Reviewer Identities/);
  assert.match(markup, /Funding round name/);
  assert.match(markup, /Changes take effect on the next reviewer request/);
  assert.match(markup, /Standard review/);
  assert.doesNotMatch(markup, /checked=""|checked="true"/);
});
