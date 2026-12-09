import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ForbiddenError,
  type AuthenticatedUser,
  UnauthenticatedError,
} from "@/lib/auth/authorization";
import { UserRole } from "@/generated/prisma/enums";
import { createFundingRoundHandlers } from "./handlers";
import {
  createFundingRoundService,
  type FundingRoundRecord,
} from "./service";

const programOfficer: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000010",
  email: "officer@fundora.test",
  displayName: "Program Officer",
  role: UserRole.PROGRAM_OFFICER,
};

function request(
  path: string,
  method: string,
  body?: string,
  origin = "http://fundora.test",
): Request {
  const headers = new Headers({ origin });
  if (body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new Request(`http://fundora.test${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body }),
  });
}

function createHandlers(options: {
  authError?: "unauthenticated" | "forbidden";
} = {}) {
  const rounds: FundingRoundRecord[] = [];
  const repository = {
    async list() {
      return [...rounds];
    },
    async create(input: { name: string; blindReviewEnabled: boolean }) {
      const round = {
        id: "00000000-0000-4000-8000-000000000001",
        ...input,
        createdAt: "2027-01-01T00:00:00.000Z",
      };
      rounds.push(round);
      return round;
    },
    async update(id: string, input: { name: string; blindReviewEnabled: boolean }) {
      const index = rounds.findIndex((round) => round.id === id);
      if (index < 0) return null;
      rounds[index] = { ...rounds[index], ...input };
      return rounds[index];
    },
  };
  const handlers = createFundingRoundHandlers({
    async requireProgramOfficer() {
      if (options.authError === "unauthenticated") {
        throw new UnauthenticatedError();
      }
      if (options.authError === "forbidden") {
        throw new ForbiddenError();
      }
      return programOfficer;
    },
    service: createFundingRoundService(repository),
  });
  return { handlers, rounds };
}

test("Program Officer can create, list, and toggle a round setting", async () => {
  const { handlers, rounds } = createHandlers();
  const createdResponse = await handlers.create(
    request(
      "/api/program-officer/funding-rounds",
      "POST",
      JSON.stringify({
        name: "2027 Grants",
        blindReviewEnabled: true,
      }),
    ),
  );
  assert.equal(createdResponse.status, 201);
  assert.equal(rounds[0]?.blindReviewEnabled, true);

  const roundId = rounds[0]!.id;
  const updateResponse = await handlers.update(
    request(
      `/api/program-officer/funding-rounds/${roundId}`,
      "PATCH",
      JSON.stringify({
        name: "2027 Grants",
        blindReviewEnabled: false,
      }),
    ),
    { params: Promise.resolve({ fundingRoundId: roundId }) },
  );
  assert.equal(updateResponse.status, 200);
  assert.equal(rounds[0]?.blindReviewEnabled, false);

  const listResponse = await handlers.list();
  const listPayload = (await listResponse.json()) as {
    fundingRounds: FundingRoundRecord[];
  };
  assert.equal(listPayload.fundingRounds[0]?.blindReviewEnabled, false);
  assert.match(listResponse.headers.get("cache-control") ?? "", /no-store/);
});

test("rejects reviewers, invalid bodies, and cross-origin updates", async () => {
  const forbidden = createHandlers({ authError: "forbidden" });
  assert.equal((await forbidden.handlers.list()).status, 403);

  const unauthenticated = createHandlers({ authError: "unauthenticated" });
  assert.equal((await unauthenticated.handlers.list()).status, 401);

  const { handlers } = createHandlers();
  const invalid = await handlers.create(
    request(
      "/api/program-officer/funding-rounds",
      "POST",
      JSON.stringify({ name: "Invalid" }),
    ),
  );
  assert.equal(invalid.status, 400);

  const crossOrigin = await handlers.create(
    request(
      "/api/program-officer/funding-rounds",
      "POST",
      JSON.stringify({ name: "Round", blindReviewEnabled: true }),
      "http://attacker.test",
    ),
  );
  assert.equal(crossOrigin.status, 403);
});

test("rejects malformed or missing funding round IDs without updating data", async () => {
  const { handlers, rounds } = createHandlers();
  const response = await handlers.update(
    request(
      "/api/program-officer/funding-rounds/not-an-id",
      "PATCH",
      JSON.stringify({ name: "Round", blindReviewEnabled: true }),
    ),
    { params: Promise.resolve({ fundingRoundId: "not-an-id" }) },
  );
  assert.equal(response.status, 400);
  assert.deepEqual(rounds, []);
});
