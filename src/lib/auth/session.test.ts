import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createSessionService,
  generateSessionToken,
  getSessionCookieName,
  getSessionCookieOptions,
  hashSessionToken,
  type NewSession,
  type SessionCookieOptions,
  type SessionCookieStore,
  type SessionRecord,
  type SessionRepository,
} from "./session";

const FIXED_NOW = new Date("2026-12-07T12:00:00.000Z");
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

class FakeCookieStore implements SessionCookieStore {
  current: { name: string; value: string; options: SessionCookieOptions } | null =
    null;
  writes: Array<{
    name: string;
    value: string;
    options: SessionCookieOptions;
  }> = [];

  get(name: string): { value: string } | undefined {
    return this.current?.name === name
      ? { value: this.current.value }
      : undefined;
  }

  set(name: string, value: string, options: SessionCookieOptions): void {
    this.writes.push({ name, value, options });
    if (options.maxAge === 0) {
      this.current = null;
      return;
    }

    this.current = { name, value, options };
  }

  delete(name: string): void {
    if (this.current?.name === name) {
      this.current = null;
    }
  }
}

function createHarness(token = generateSessionToken()) {
  const cookies = new FakeCookieStore();
  const persisted: NewSession[] = [];
  let sessionRecord: SessionRecord | null = null;

  const repository: SessionRepository = {
    async create(session) {
      persisted.push(session);
      sessionRecord = {
        userId: session.userId,
        expiresAt: session.expiresAt,
        revokedAt: null,
      };
    },
    async findByTokenHash(tokenHash) {
      return persisted[0]?.tokenHash === tokenHash ? sessionRecord : null;
    },
    async revokeByTokenHash(tokenHash, revokedAt) {
      if (persisted[0]?.tokenHash === tokenHash && sessionRecord) {
        sessionRecord = { ...sessionRecord, revokedAt };
      }
    },
  };

  const service = createSessionService({
    repository,
    getCookies: async () => cookies,
    now: () => new Date(FIXED_NOW),
    generateToken: () => token,
    environment: "production",
  });

  return {
    cookies,
    persisted,
    service,
    getSessionRecord: () => sessionRecord,
    setSessionRecord: (record: SessionRecord | null) => {
      sessionRecord = record;
    },
  };
}

test("generates random 32-byte tokens and SHA-256 hex hashes", () => {
  const token = generateSessionToken();
  const decoded = Buffer.from(token, "base64url");

  assert.equal(decoded.length, 32);
  assert.equal(decoded.toString("base64url"), token);
  assert.match(hashSessionToken(token), /^[0-9a-f]{64}$/);
  assert.notEqual(generateSessionToken(), token);
});

test("persists only the token hash and sets an absolute seven-day cookie", async () => {
  const token = generateSessionToken();
  const harness = createHarness(token);

  await harness.service.createSession("user-123");

  assert.equal(harness.persisted.length, 1);
  assert.deepEqual(Object.keys(harness.persisted[0]).sort(), [
    "expiresAt",
    "tokenHash",
    "userId",
  ]);
  assert.equal(harness.persisted[0].tokenHash, hashSessionToken(token));
  assert.notEqual(harness.persisted[0].tokenHash, token);
  assert.equal(
    harness.persisted[0].expiresAt.getTime(),
    FIXED_NOW.getTime() + SESSION_TTL_MS,
  );
  assert.equal(harness.cookies.current?.value, token);
  assert.equal(harness.cookies.current?.name, "__Host-fundora_session");
  assert.deepEqual(harness.cookies.current?.options, {
    expires: new Date(FIXED_NOW.getTime() + SESSION_TTL_MS),
    httpOnly: true,
    maxAge: SESSION_TTL_MS / 1000,
    path: "/",
    sameSite: "lax",
    secure: true,
  });
});

test("uses a non-prefixed cookie name and disables Secure outside production", () => {
  assert.equal(getSessionCookieName("development"), "fundora_session");
  assert.deepEqual(
    getSessionCookieOptions(FIXED_NOW, "development"),
    {
      expires: FIXED_NOW,
      httpOnly: true,
      maxAge: SESSION_TTL_MS / 1000,
      path: "/",
      sameSite: "lax",
      secure: false,
    },
  );
});

test("deletes only the named cookie from the fake cookie store", () => {
  const cookies = new FakeCookieStore();
  cookies.set(
    "fundora_session",
    "token",
    getSessionCookieOptions(FIXED_NOW, "development"),
  );

  cookies.delete("another_cookie");
  assert.equal(cookies.current?.value, "token");

  cookies.delete("fundora_session");
  assert.equal(cookies.current, null);
});

test("returns the principal for an active session", async () => {
  const harness = createHarness();
  await harness.service.createSession("user-123");

  assert.deepEqual(await harness.service.getSession(), {
    userId: "user-123",
    expiresAt: new Date(FIXED_NOW.getTime() + SESSION_TTL_MS),
  });
});

test("rejects expired and revoked sessions", async () => {
  const harness = createHarness();
  await harness.service.createSession("user-123");
  const current = harness.getSessionRecord();
  assert.ok(current);

  harness.setSessionRecord({
    ...current,
    expiresAt: FIXED_NOW,
  });
  assert.equal(await harness.service.getSession(), null);

  harness.setSessionRecord({
    ...current,
    revokedAt: new Date(FIXED_NOW.getTime() - 1),
  });
  assert.equal(await harness.service.getSession(), null);
});

test("revokes the stored session and removes its cookie", async () => {
  const harness = createHarness();
  await harness.service.createSession("user-123");
  const cookieName = getSessionCookieName("production");

  await harness.service.revokeSession();

  assert.equal(harness.getSessionRecord()?.revokedAt?.getTime(), FIXED_NOW.getTime());
  assert.equal(harness.cookies.writes[1].name, cookieName);
  assert.equal(harness.cookies.writes[1].value, "");
  assert.deepEqual(harness.cookies.writes[1].options, {
    expires: new Date(0),
    httpOnly: true,
    maxAge: 0,
    path: "/",
    sameSite: "lax",
    secure: true,
  });
  assert.equal(harness.cookies.current, null);
});

test("ignores malformed cookie tokens and still clears them on revocation", async () => {
  const harness = createHarness();
  harness.cookies.set(
    getSessionCookieName("production"),
    "not-a-session-token",
    getSessionCookieOptions(FIXED_NOW, "production"),
  );

  assert.equal(await harness.service.getSession(), null);
  await harness.service.revokeSession();
  assert.equal(harness.cookies.current, null);
  assert.deepEqual(harness.persisted, []);
});

test("revocation is safe when no cookie exists and when called repeatedly", async () => {
  const withoutSession = createHarness();
  await withoutSession.service.revokeSession();
  assert.deepEqual(withoutSession.persisted, []);
  assert.equal(withoutSession.cookies.writes[0].options.maxAge, 0);

  const repeated = createHarness();
  await repeated.service.createSession("user-123");
  await repeated.service.revokeSession();
  await repeated.service.revokeSession();

  assert.equal(repeated.cookies.writes.length, 3);
  assert.equal(repeated.getSessionRecord()?.revokedAt?.getTime(), FIXED_NOW.getTime());
});
