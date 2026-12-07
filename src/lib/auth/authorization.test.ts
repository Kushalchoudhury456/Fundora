import assert from "node:assert/strict";
import { test } from "node:test";
import { UserRole } from "../../generated/prisma/enums";
import {
  authErrorResponse,
  createAuthorizationService,
  ForbiddenError,
  UnauthenticatedError,
  type AuthenticatedUser,
} from "./authorization";

const session = {
  userId: "server-session-user",
  expiresAt: new Date("2026-12-14T12:00:00.000Z"),
};

const programOfficer: AuthenticatedUser = {
  id: "server-session-user",
  email: "officer@fundora.test",
  displayName: "Program Officer",
  role: UserRole.PROGRAM_OFFICER,
};

function createService(
  user: AuthenticatedUser | null,
  currentSession: typeof session | null = session,
) {
  let lookedUpUserId: string | null = null;
  const service = createAuthorizationService({
    async getSession() {
      return currentSession;
    },
    async findEnabledUserById(userId) {
      lookedUpUserId = userId;
      return user;
    },
  });

  return { service, getLookedUpUserId: () => lookedUpUserId };
}

test("resolves the current identity and role from the session and database", async () => {
  const { service, getLookedUpUserId } = createService(programOfficer);

  assert.deepEqual(await service.getCurrentUser(), programOfficer);
  assert.equal(getLookedUpUserId(), "server-session-user");
});

test("treats a disabled or missing database user as unauthenticated", async () => {
  const disabled = createService(null);

  assert.equal(await disabled.service.getCurrentUser(), null);
  await assert.rejects(
    disabled.service.requireUser(),
    UnauthenticatedError,
  );
});

test("does not query a user without a valid session", async () => {
  const { service, getLookedUpUserId } = createService(programOfficer, null);

  assert.equal(await service.getCurrentUser(), null);
  assert.equal(getLookedUpUserId(), null);
});

test("enforces Program Officer and Reviewer permissions distinctly", async () => {
  const officers = createService(programOfficer).service;
  const reviewer = {
    ...programOfficer,
    role: UserRole.REVIEWER,
  };
  const reviewers = createService(reviewer).service;

  assert.equal(
    (await officers.requireRole(UserRole.PROGRAM_OFFICER)).role,
    UserRole.PROGRAM_OFFICER,
  );
  await assert.rejects(
    officers.requireRole(UserRole.REVIEWER),
    ForbiddenError,
  );
  assert.equal(
    (await reviewers.requireRole([UserRole.REVIEWER])).role,
    UserRole.REVIEWER,
  );
  await assert.rejects(
    reviewers.requireRole(UserRole.PROGRAM_OFFICER),
    ForbiddenError,
  );
});

test("maps unauthenticated and forbidden API access to explicit status codes", async () => {
  const unauthorized = authErrorResponse(new UnauthenticatedError());
  const forbidden = authErrorResponse(new ForbiddenError());

  assert.equal(unauthorized?.status, 401);
  assert.equal(forbidden?.status, 403);
  assert.equal(authErrorResponse(new Error("unrelated")), null);
});
