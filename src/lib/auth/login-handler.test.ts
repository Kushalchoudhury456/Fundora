import assert from "node:assert/strict";
import { test } from "node:test";
import { UserRole } from "../../generated/prisma/enums";
import {
  createLoginHandler,
  type LoginHandlerDependencies,
  type LoginUserRecord,
} from "./login-handler";

const user: LoginUserRecord = {
  id: "server-user-id",
  passwordHash: "stored-password-hash",
  role: UserRole.PROGRAM_OFFICER,
  disabledAt: null,
};

function makeRequest(
  body: string,
  options: {
    origin?: string | null;
    contentType?: string | null;
    contentLength?: string | null;
  } = {},
): Request {
  const headers = new Headers();
  const origin = options.origin === undefined
    ? "http://fundora.test"
    : options.origin;
  const contentType = options.contentType === undefined
    ? "application/json"
    : options.contentType;
  if (origin !== null) {
    headers.set("origin", origin);
  }
  if (contentType !== null) {
    headers.set("content-type", contentType);
  }
  if (options.contentLength !== undefined && options.contentLength !== null) {
    headers.set("content-length", options.contentLength);
  }

  return new Request("http://fundora.test/api/auth/login", {
    method: "POST",
    headers,
    body,
  });
}

function makeHandler(
  overrides: Partial<LoginHandlerDependencies> = {},
): {
  handler: (request: Request) => Promise<Response>;
  calls: { email?: string; verifiedHash?: unknown; sessionUserId?: string };
} {
  const calls: {
    email?: string;
    verifiedHash?: unknown;
    sessionUserId?: string;
  } = {};
  const dependencies: LoginHandlerDependencies = {
    async findUserByEmail(email) {
      calls.email = email;
      return user;
    },
    async verifyPassword(password, encodedHash) {
      calls.verifiedHash = encodedHash;
      return password === "correct-password" && encodedHash === user.passwordHash;
    },
    async createSession(userId) {
      calls.sessionUserId = userId;
    },
    ...overrides,
  };

  return { handler: createLoginHandler(dependencies), calls };
}

test("normalizes email and creates a session for a valid Program Officer", async () => {
  const { handler, calls } = makeHandler();
  const response = await handler(
    makeRequest(
      JSON.stringify({
        email: "  MAYA.CHEN@FUNDORA.TEST ",
        password: "correct-password",
        role: "REVIEWER",
        userId: "client-controlled-id",
      }),
    ),
  );
  const payload: unknown = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(payload, { redirectTo: "/program-officer" });
  assert.equal(calls.email, "maya.chen@fundora.test");
  assert.equal(calls.sessionUserId, "server-user-id");
  assert.deepEqual(Object.keys(payload as object), ["redirectTo"]);
});

test("routes a valid Reviewer to the Reviewer landing page", async () => {
  const reviewer = { ...user, role: UserRole.REVIEWER };
  const { handler } = makeHandler({
    async findUserByEmail() {
      return reviewer;
    },
  });

  const response = await handler(
    makeRequest(
      JSON.stringify({
        email: "reviewer@fundora.test",
        password: "correct-password",
      }),
    ),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { redirectTo: "/reviewer" });
});

test("uses the same invalid-credential response for wrong, unknown, and disabled users", async () => {
  const invalidPasswordHandler = makeHandler().handler;
  const wrongPassword = await invalidPasswordHandler(
    makeRequest(
      JSON.stringify({
        email: "maya.chen@fundora.test",
        password: "wrong-password",
      }),
    ),
  );

  const unknown = makeHandler({
    async findUserByEmail() {
      return null;
    },
  });
  const unknownResponse = await unknown.handler(
    makeRequest(
      JSON.stringify({
        email: "unknown@fundora.test",
        password: "wrong-password",
      }),
    ),
  );

  const disabled = makeHandler({
    async findUserByEmail() {
      return { ...user, disabledAt: new Date() };
    },
  });
  const disabledResponse = await disabled.handler(
    makeRequest(
      JSON.stringify({
        email: "disabled@fundora.test",
        password: "correct-password",
      }),
    ),
  );

  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownResponse.status, 401);
  assert.equal(disabledResponse.status, 401);
  const wrongBody = await wrongPassword.text();
  assert.equal(await unknownResponse.text(), wrongBody);
  assert.equal(await disabledResponse.text(), wrongBody);
  assert.equal(unknown.calls.verifiedHash === undefined, false);
  assert.equal(disabled.calls.sessionUserId, undefined);
});

test("rejects malformed JSON and invalid credentials input before database access", async () => {
  let lookupCount = 0;
  const { handler } = makeHandler({
    async findUserByEmail() {
      lookupCount += 1;
      return user;
    },
  });

  const malformedJson = await handler(makeRequest("{"));
  const malformedFields = await handler(
    makeRequest(JSON.stringify({ email: "not-an-email", password: "" })),
  );

  assert.equal(malformedJson.status, 400);
  assert.equal(malformedFields.status, 400);
  assert.equal(lookupCount, 0);
});

test("rejects oversized bodies with missing, accurate, or underreported lengths", async () => {
  let lookupCount = 0;
  const { handler } = makeHandler({
    async findUserByEmail() {
      lookupCount += 1;
      return user;
    },
  });
  const oversizedMalformedBody = "{".padEnd(9 * 1024, "x");
  const bodyLength = Buffer.byteLength(oversizedMalformedBody);

  const withLength = await handler(
    makeRequest(oversizedMalformedBody, {
      contentLength: String(bodyLength),
    }),
  );
  const withoutLength = await handler(
    makeRequest(oversizedMalformedBody, { contentLength: null }),
  );
  const underreportedLength = await handler(
    makeRequest(oversizedMalformedBody, { contentLength: "1" }),
  );

  assert.equal(withLength.status, 413);
  assert.equal(withoutLength.status, 413);
  assert.equal(underreportedLength.status, 413);
  assert.equal(lookupCount, 0);
});

test("rejects missing or cross-origin requests before credential lookup", async () => {
  let lookupCount = 0;
  const { handler } = makeHandler({
    async findUserByEmail() {
      lookupCount += 1;
      return user;
    },
  });
  const body = JSON.stringify({
    email: "maya.chen@fundora.test",
    password: "correct-password",
  });

  const missingOrigin = await handler(makeRequest(body, { origin: null }));
  const siblingOrigin = await handler(
    makeRequest(body, { origin: "http://attacker.fundora.test" }),
  );

  assert.equal(missingOrigin.status, 403);
  assert.equal(siblingOrigin.status, 403);
  assert.equal(lookupCount, 0);
});

test("rejects non-JSON login bodies before credential lookup", async () => {
  let lookupCount = 0;
  const { handler } = makeHandler({
    async findUserByEmail() {
      lookupCount += 1;
      return user;
    },
  });

  const response = await handler(
    makeRequest(
      JSON.stringify({
        email: "maya.chen@fundora.test",
        password: "correct-password",
      }),
      { contentType: "text/plain" },
    ),
  );

  assert.equal(response.status, 415);
  assert.equal(lookupCount, 0);
});

test("returns a generic server error without exposing database details", async () => {
  const { handler } = makeHandler({
    async findUserByEmail() {
      throw new Error("database passwordHash and tokenHash details");
    },
  });
  const response = await handler(
    makeRequest(
      JSON.stringify({
        email: "maya.chen@fundora.test",
        password: "correct-password",
      }),
    ),
  );
  const body = await response.text();

  assert.equal(response.status, 500);
  assert.equal(body, '{"error":"Sign-in is temporarily unavailable."}');
  assert.doesNotMatch(body, /database|passwordHash|tokenHash/);
});
