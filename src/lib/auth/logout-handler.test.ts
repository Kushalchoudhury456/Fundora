import assert from "node:assert/strict";
import { test } from "node:test";
import { createLogoutHandler } from "./logout-handler";

function makeRequest(origin: string | null = "http://fundora.test"): Request {
  const headers = new Headers();
  if (origin !== null) {
    headers.set("origin", origin);
  }

  return new Request("http://fundora.test/api/auth/logout", {
    method: "POST",
    headers,
  });
}

test("logout revokes the current session and returns no session data", async () => {
  let revokeCount = 0;
  const handler = createLogoutHandler(async () => {
    revokeCount += 1;
  });

  const firstResponse = await handler(makeRequest());
  const secondResponse = await handler(makeRequest());

  assert.equal(firstResponse.status, 200);
  assert.deepEqual(await firstResponse.json(), { success: true });
  assert.equal(secondResponse.status, 200);
  assert.equal(revokeCount, 2);
});

test("rejects missing or cross-origin logout requests without revoking", async () => {
  let revokeCount = 0;
  const handler = createLogoutHandler(async () => {
    revokeCount += 1;
  });

  const missingOrigin = await handler(makeRequest(null));
  const siblingOrigin = await handler(
    makeRequest("http://attacker.fundora.test"),
  );

  assert.equal(missingOrigin.status, 403);
  assert.equal(siblingOrigin.status, 403);
  assert.equal(revokeCount, 0);
});

test("logout hides internal revocation errors", async () => {
  const handler = createLogoutHandler(async () => {
    throw new Error("raw token hash database failure");
  });
  const response = await handler(makeRequest());
  const body = await response.text();

  assert.equal(response.status, 500);
  assert.equal(body, '{"error":"Sign-out is temporarily unavailable."}');
  assert.doesNotMatch(body, /raw token|hash|database/);
});
