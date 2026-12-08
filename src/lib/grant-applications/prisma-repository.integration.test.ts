import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  ApplicationStatus,
  DecisionOutcome,
  UserRole,
} from "@/generated/prisma/enums";
import { buildApplicationOrderBy } from "./list-order";
import {
  APPLICATION_SORT_FIELDS,
  SORT_DIRECTIONS,
  type ApplicationSortField,
  type SortDirection,
} from "./validation";

// Only the development Neon branch is allowed. The test writes inside one
// transaction and always rolls it back, so no fixture rows are committed.
const DEVELOPMENT_BRANCH_HOST =
  "ep-blue-flower-biu7tawa.c-5.ap-southeast-1.aws.neon.tech";

const STATUS_ORDER = [
  ApplicationStatus.SUBMITTED,
  ApplicationStatus.ASSIGNED,
  ApplicationStatus.UNDER_REVIEW,
  ApplicationStatus.DECIDED,
];

// The test runs about two dozen sequential queries against a remote database,
// which exceeds Prisma's 5 s default. This applies to this test's transaction only.
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

class RollbackProbe extends Error {}

type Fixture = {
  id: string;
  organizationName: string;
  amountRequested: string;
  submissionDate: string;
  createdAt: string;
  status: ApplicationStatus;
};

function assertDevelopmentBranch(): void {
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    let hostname = "";
    try {
      hostname = new URL(process.env[name] ?? "").hostname;
    } catch {
      // An unset or malformed value fails the check below.
    }
    if (hostname !== DEVELOPMENT_BRANCH_HOST) {
      throw new Error(
        `${name} must target the development Neon branch; refusing to run.`,
      );
    }
  }
}

function compareFixtures(
  sort: ApplicationSortField,
  direction: SortDirection,
  left: Fixture,
  right: Fixture,
): number {
  const keys: Record<ApplicationSortField, (fixture: Fixture) => number | string> = {
    createdAt: (fixture) => Date.parse(fixture.createdAt),
    submissionDate: (fixture) => fixture.submissionDate,
    amountRequested: (fixture) => Number(fixture.amountRequested),
    organizationName: (fixture) => fixture.organizationName,
    status: (fixture) => STATUS_ORDER.indexOf(fixture.status),
  };
  const a = keys[sort](left);
  const b = keys[sort](right);
  const primary = a < b ? -1 : a > b ? 1 : 0;
  return (direction === "asc" ? primary : -primary) || (left.id < right.id ? -1 : 1);
}

test(
  "Neon list ordering sorts every allowlisted field with a stable id tie-breaker (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const { prisma } = await import("@/lib/prisma");

    const token = `r6sort-${randomUUID()}`;
    const [id1, id2, id3, id4, id5, id6] = Array.from({ length: 6 }, () =>
      randomUUID(),
    ).sort();
    // Every sortable field has ties; amounts differ numerically from their
    // text order ("1000.00" < "25.00" < "9.50" as strings).
    const fixtures: Fixture[] = [
      { id: id1, organizationName: `${token} Alpha`, amountRequested: "9.50", submissionDate: "2026-03-02", createdAt: "2026-02-03T10:00:00.000Z", status: ApplicationStatus.SUBMITTED },
      { id: id2, organizationName: `${token} Bravo`, amountRequested: "100.00", submissionDate: "2026-03-01", createdAt: "2026-02-01T10:00:00.000Z", status: ApplicationStatus.SUBMITTED },
      { id: id3, organizationName: `${token} Charlie`, amountRequested: "100.00", submissionDate: "2026-03-02", createdAt: "2026-02-02T10:00:00.000Z", status: ApplicationStatus.ASSIGNED },
      { id: id4, organizationName: `${token} Delta`, amountRequested: "1000.00", submissionDate: "2026-03-01", createdAt: "2026-02-02T10:00:00.000Z", status: ApplicationStatus.UNDER_REVIEW },
      { id: id5, organizationName: `${token} Echo`, amountRequested: "25.00", submissionDate: "2026-03-03", createdAt: "2026-02-04T10:00:00.000Z", status: ApplicationStatus.DECIDED },
      { id: id6, organizationName: `${token} Alpha`, amountRequested: "25.00", submissionDate: "2026-03-03", createdAt: "2026-02-04T10:00:00.000Z", status: ApplicationStatus.SUBMITTED },
    ];

    await assert.rejects(
      prisma.$transaction(async (transaction) => {
        const owner = await transaction.user.create({
          data: {
            email: `${token}@fundora.test`,
            passwordHash: "not-a-real-password-hash",
            displayName: "R6 sort fixture",
            role: UserRole.PROGRAM_OFFICER,
          },
          select: { id: true },
        });
        const round = await transaction.fundingRound.create({
          data: { name: token },
          select: { id: true },
        });
        // One round trip for all fixtures instead of one per application.
        await transaction.grantApplication.createMany({
          data: fixtures.map((fixture) => ({
            id: fixture.id,
            organizationName: fixture.organizationName,
            contactEmail: `${token}@fundora.test`,
            amountRequested: fixture.amountRequested,
            submissionDate: new Date(`${fixture.submissionDate}T00:00:00.000Z`),
            createdAt: new Date(fixture.createdAt),
            status: fixture.status,
            fundingRoundId: round.id,
            ownerId: owner.id,
            ...(fixture.status === ApplicationStatus.DECIDED && {
              decisionOutcome: DecisionOutcome.REJECTED,
              decidedAt: new Date("2026-03-05T10:00:00.000Z"),
              decidedById: owner.id,
              decisionRationale: "R6 sort fixture rolled back.",
            }),
          })),
        });

        // Mirrors the repository's where/orderBy/skip/take, scoped to the
        // fixture owner so existing demo records are never returned.
        const list = async (
          sort: ApplicationSortField,
          direction: SortDirection,
          options: { page?: number; pageSize?: number; status?: ApplicationStatus } = {},
        ) => {
          const { page = 1, pageSize = 50, status } = options;
          const rows = await transaction.grantApplication.findMany({
            where: {
              ownerId: owner.id,
              archivedAt: null,
              ...(status && { status }),
              organizationName: { contains: token, mode: "insensitive" },
            },
            orderBy: buildApplicationOrderBy({ sort, direction }),
            skip: (page - 1) * pageSize,
            take: pageSize,
            select: { id: true },
          });
          return rows.map((row) => row.id);
        };
        const expected = (
          sort: ApplicationSortField,
          direction: SortDirection,
          subset: Fixture[] = fixtures,
        ) =>
          [...subset]
            .sort((a, b) => compareFixtures(sort, direction, a, b))
            .map((fixture) => fixture.id);

        for (const sort of APPLICATION_SORT_FIELDS) {
          for (const direction of SORT_DIRECTIONS) {
            assert.deepEqual(
              await list(sort, direction),
              expected(sort, direction),
              `${sort} ${direction}`,
            );
          }
        }

        // Equal createdAt rows (ids 3 and 4) keep id ascending in both directions.
        const createdDesc = await list("createdAt", "desc");
        assert.ok(createdDesc.indexOf(id3) < createdDesc.indexOf(id4));
        const createdAsc = await list("createdAt", "asc");
        assert.ok(createdAsc.indexOf(id3) < createdAsc.indexOf(id4));

        // Pages of two over a status sort split the three tied SUBMITTED rows.
        const pages = [
          await list("status", "asc", { page: 1, pageSize: 2 }),
          await list("status", "asc", { page: 2, pageSize: 2 }),
          await list("status", "asc", { page: 3, pageSize: 2 }),
          await list("status", "asc", { page: 4, pageSize: 2 }),
        ];
        assert.deepEqual(pages.flat(), expected("status", "asc"));
        assert.equal(new Set(pages.flat()).size, fixtures.length);
        assert.deepEqual(pages[3], []);

        // Sorting combined with a status filter and pagination.
        const submitted = fixtures.filter(
          (fixture) => fixture.status === ApplicationStatus.SUBMITTED,
        );
        const filteredExpected = expected("amountRequested", "desc", submitted);
        assert.equal(filteredExpected.length, 3);
        assert.deepEqual(
          [
            ...(await list("amountRequested", "desc", {
              status: ApplicationStatus.SUBMITTED,
              pageSize: 2,
            })),
            ...(await list("amountRequested", "desc", {
              status: ApplicationStatus.SUBMITTED,
              pageSize: 2,
              page: 2,
            })),
          ],
          filteredExpected,
        );

        throw new RollbackProbe("Leave no sort fixtures in the database.");
      }, TRANSACTION_OPTIONS),
      (error: unknown) => error instanceof RollbackProbe,
    );

    assert.equal(
      await prisma.grantApplication.count({
        where: { organizationName: { contains: token } },
      }),
      0,
    );
  },
);
