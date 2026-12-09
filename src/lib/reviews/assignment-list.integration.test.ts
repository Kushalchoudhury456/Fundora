import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { ApplicationStatus, UserRole } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { buildReviewerAssignmentWhere } from "./assignment-list-query";
import {
  ASSIGNMENT_SORT_DIRECTIONS,
  ASSIGNMENT_SORT_FIELDS,
  parseReviewerAssignmentListQuery,
  type AssignmentSortDirection,
  type AssignmentSortField,
} from "./validation";

// Only the development Neon branch is allowed. All fixtures are written inside one
// transaction that is always rolled back, so no rows are committed.
const DEVELOPMENT_BRANCH_HOST =
  "ep-blue-flower-biu7tawa.c-5.ap-southeast-1.aws.neon.tech";

// Many sequential queries over a remote connection exceed Prisma's 5 s default.
// This applies to this test's transaction only.
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 90_000 };

class RollbackProbe extends Error {}

type Fixture = {
  episodeId: string;
  applicationId: string;
  organizationName: string;
  round: 1 | 2;
  status: ApplicationStatus;
  dueDate: string;
  assignedAt: string;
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

const STATUS_ORDER: ApplicationStatus[] = [ApplicationStatus.ASSIGNED, ApplicationStatus.UNDER_REVIEW];

function compare(
  sort: AssignmentSortField,
  direction: AssignmentSortDirection,
  left: Fixture,
  right: Fixture,
): number {
  const sign = direction === "asc" ? 1 : -1;
  const order = (a: number | string, b: number | string) => (a < b ? -1 : a > b ? 1 : 0);
  const byId = order(left.episodeId, right.episodeId);
  const byAssigned = order(left.assignedAt, right.assignedAt);
  switch (sort) {
    case "applicationReference":
      return sign * order(left.applicationId, right.applicationId) || byId;
    case "organizationName":
      return sign * order(left.organizationName, right.organizationName) || byId;
    case "dueDate":
      return (
        sign * order(left.dueDate, right.dueDate) || -byAssigned || byId
      );
    case "assignedAt":
      return sign * byAssigned || byId;
    case "status":
      return (
        sign *
          order(STATUS_ORDER.indexOf(left.status), STATUS_ORDER.indexOf(right.status)) ||
        byId
      );
  }
}

test(
  "Neon reviewer assignment list filters, sorts, paginates and isolates reviewers (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const [{ prisma }, { buildReviewerAssignmentListQueries, toReviewerAssignmentPage }] =
      await Promise.all([import("@/lib/prisma"), import("./prisma-repository")]);

    const token = `r6rev-${randomUUID()}`;
    const [officerId, reviewerA, reviewerB] = Array.from({ length: 3 }, () => randomUUID());
    const roundIds = [randomUUID(), randomUUID()];
    const ids = Array.from({ length: 6 }, () => randomUUID()).sort();
    const applicationIds = Array.from({ length: 6 }, () => randomUUID()).sort();
    const T1 = "2026-06-01T10:00:00.000Z";
    const T2 = "2026-06-02T10:00:00.000Z";
    const T3 = "2026-06-03T10:00:00.000Z";
    const A = ApplicationStatus.ASSIGNED;
    const U = ApplicationStatus.UNDER_REVIEW;
    // Reviewer A's eligible assignments. Ties: a1/a2 share due date and assignedAt,
    // a3/a4 share due date and assignedAt.
    const fixtures: Fixture[] = [
      { episodeId: ids[0], applicationId: applicationIds[0], organizationName: `${token} Alpha`, round: 1, status: A, dueDate: "2026-06-10", assignedAt: T1 },
      { episodeId: ids[1], applicationId: applicationIds[1], organizationName: `${token} Bravo`, round: 1, status: U, dueDate: "2026-06-10", assignedAt: T1 },
      { episodeId: ids[2], applicationId: applicationIds[2], organizationName: `${token} Charlie`, round: 2, status: A, dueDate: "2026-06-20", assignedAt: T2 },
      { episodeId: ids[3], applicationId: applicationIds[3], organizationName: `${token} Alpha`, round: 2, status: U, dueDate: "2026-06-20", assignedAt: T2 },
      { episodeId: ids[4], applicationId: applicationIds[4], organizationName: `${token} Delta`, round: 1, status: A, dueDate: "2026-06-05", assignedAt: T3 },
      { episodeId: ids[5], applicationId: applicationIds[5], organizationName: `${token} Echo`, round: 2, status: A, dueDate: "2026-06-30", assignedAt: T1 },
    ];
    // Ineligible rows verify active-assignment and reviewer isolation.
    const extras = {
      conflicted: { application: randomUUID(), episode: randomUUID() },
      removed: { application: randomUUID(), episode: randomUUID() },
      completed: { application: randomUUID(), episode: randomUUID() },
      other: { application: randomUUID(), episode: randomUUID() },
    };

    await assert.rejects(
      prisma.$transaction(async (transaction) => {
        const user = (id: string, role: UserRole, label: string) => ({
          id,
          email: `${token}-${label}@fundora.test`,
          passwordHash: "not-a-real-password-hash",
          displayName: `R6 reviewer fixture ${label}`,
          role,
        });
        await transaction.user.createMany({
          data: [
            user(officerId, UserRole.PROGRAM_OFFICER, "officer"),
            user(reviewerA, UserRole.REVIEWER, "a"),
            user(reviewerB, UserRole.REVIEWER, "b"),
          ],
        });
        await transaction.fundingRound.createMany({
          data: roundIds.map((id, index) => ({
            id,
            name: `${token} Round ${index + 1}`,
            blindReviewEnabled: index === 1,
          })),
        });

        const application = (
          id: string,
          organizationName: string,
          status: ApplicationStatus,
          fundingRoundId: string,
        ) => ({
          id,
          organizationName,
          contactEmail: `${token}@fundora.test`,
          amountRequested: "100.00",
          submissionDate: new Date("2026-05-01T00:00:00.000Z"),
          status,
          fundingRoundId,
          ownerId: officerId,
        });
        await transaction.grantApplication.createMany({
          data: [
            ...fixtures.map((fixture, index) =>
              application(applicationIds[index], fixture.organizationName, fixture.status, roundIds[fixture.round - 1]),
            ),
            application(extras.conflicted.application, `${token} Alpha Conflicted`, A, roundIds[0]),
            application(extras.removed.application, `${token} Alpha Removed`, A, roundIds[0]),
            application(extras.completed.application, `${token} Alpha Completed`, U, roundIds[0]),
            application(extras.other.application, `${token} Alpha Other Reviewer`, A, roundIds[0]),
          ],
        });

        const episode = (
          id: string,
          applicationId: string,
          reviewerId: string,
          dueDate: string,
          assignedAt: string,
          state: { removedAt?: Date; completedAt?: Date } = {},
        ) => ({
          id,
          applicationId,
          reviewerId,
          assignedById: officerId,
          dueDate: new Date(`${dueDate}T00:00:00.000Z`),
          assignedAt: new Date(assignedAt),
          ...state,
        });
        await transaction.reviewerAssignmentEpisode.createMany({
          data: [
            ...fixtures.map((fixture, index) =>
              episode(fixture.episodeId, applicationIds[index], reviewerA, fixture.dueDate, fixture.assignedAt),
            ),
            episode(extras.conflicted.episode, extras.conflicted.application, reviewerA, "2026-06-01", T1),
            episode(extras.removed.episode, extras.removed.application, reviewerA, "2026-06-01", T1, {
              removedAt: new Date("2026-06-04T10:00:00.000Z"),
            }),
            episode(extras.completed.episode, extras.completed.application, reviewerA, "2026-06-01", T1, {
              completedAt: new Date("2026-06-04T10:00:00.000Z"),
            }),
            // Reviewer B's own assignment, earliest due date so it would lead if leaked.
            episode(extras.other.episode, extras.other.application, reviewerB, "2026-05-01", T1),
          ],
        });
        await transaction.conflictDeclaration.create({
          data: {
            applicationId: extras.conflicted.application,
            reviewerId: reviewerA,
            reason: "R6 reviewer fixture, rolled back.",
          },
        });

        const list = async (reviewerId: string, params: Record<string, string> = {}) => {
          const query = parseReviewerAssignmentListQuery(new URLSearchParams(params));
          const where = buildReviewerAssignmentWhere(reviewerId, query);
          const applicationWhere =
            where.application as Prisma.GrantApplicationWhereInput;
          const blindAssignmentCount =
            query.sort === "organizationName"
              ? await transaction.reviewerAssignmentEpisode.count({
                  where: {
                    ...where,
                    application: {
                      ...applicationWhere,
                      fundingRound: { blindReviewEnabled: true },
                    },
                  },
                })
              : 0;
          const queries = buildReviewerAssignmentListQueries(
            transaction,
            reviewerId,
            query,
            blindAssignmentCount === 0,
          );
          const [rows, total, rounds] = await Promise.all([
            queries.page,
            queries.count,
            queries.fundingRounds,
          ]);
          const page = toReviewerAssignmentPage(rows, total, rounds);
          return {
            ids: page.assignments.map((entry) => entry.id),
            total: page.total,
            rounds: page.fundingRounds,
            assignments: page.assignments,
            query,
          };
        };
        const expected = (
          sort: AssignmentSortField,
          direction: AssignmentSortDirection,
          subset: Fixture[] = fixtures,
        ) =>
          [...subset]
            .sort((a, b) =>
              compare(
                sort === "organizationName" &&
                  subset.some((fixture) => fixture.round === 2)
                  ? "applicationReference"
                  : sort,
                direction,
                a,
                b,
              ),
            )
            .map((fixture) => fixture.episodeId);

        // All four sort fields, both directions, including id tie-breaking.
        for (const sort of ASSIGNMENT_SORT_FIELDS) {
          for (const direction of ASSIGNMENT_SORT_DIRECTIONS) {
            const result = await list(reviewerA, { sort, direction });
            assert.deepEqual(result.ids, expected(sort, direction), `${sort} ${direction}`);
            assert.equal(result.total, fixtures.length);
          }
        }

        // Default order and reviewer isolation: conflicted, removed, completed and
        // reviewer B's assignments never appear for reviewer A.
        const defaults = await list(reviewerA);
        assert.deepEqual(defaults.ids, expected("dueDate", "asc"));
        assert.equal(defaults.query.sort, "dueDate");
        assert.doesNotMatch(JSON.stringify(defaults.assignments), /ownerId|reviewerId/);
        for (const assignment of defaults.assignments) {
          if (assignment.application.fundingRound.id === roundIds[0]) {
            assert.ok(assignment.application.organizationName?.startsWith(token));
            assert.ok(assignment.application.contactEmail?.endsWith("@fundora.test"));
          } else {
            assert.equal(assignment.application.organizationName, undefined);
            assert.equal(assignment.application.contactEmail, undefined);
          }
        }
        assert.ok(
          defaults.assignments.every((entry) =>
            entry.application.reference.startsWith("APP-"),
          ),
        );
        for (const extra of Object.values(extras)) {
          assert.ok(!defaults.ids.includes(extra.episode));
        }
        assert.deepEqual(defaults.rounds.map((round) => round.id), roundIds);
        const forB = await list(reviewerB);
        assert.deepEqual(forB.ids, [extras.other.episode]);
        assert.deepEqual(forB.rounds.map((round) => round.id), [roundIds[0]]);

        // Generic references work across modes; identity search is excluded for blind rounds.
        const referenceFixture = fixtures[3]!;
        assert.deepEqual(
          (
            await list(reviewerA, {
              search: `APP-${referenceFixture.applicationId.toUpperCase()}`,
            })
          ).ids,
          [referenceFixture.episodeId],
        );
        assert.deepEqual(
          (await list(reviewerA, { search: `${token} Alpha` })).ids,
          [fixtures[0]!.episodeId],
        );

        // Funding-round and status filters, individually and together.
        const inRound2 = fixtures.filter((fixture) => fixture.round === 2);
        const underReview = fixtures.filter((fixture) => fixture.status === U);
        const both = inRound2.filter((fixture) => fixture.status === U);
        const roundResult = await list(reviewerA, { fundingRoundId: roundIds[1] });
        assert.deepEqual(roundResult.ids, expected("dueDate", "asc", inRound2));
        assert.equal(roundResult.total, inRound2.length);
        assert.deepEqual((await list(reviewerA, { status: U })).ids, expected("dueDate", "asc", underReview));
        assert.deepEqual(
          (await list(reviewerA, { fundingRoundId: roundIds[1], status: U, sort: "applicationReference", direction: "desc" })).ids,
          expected("applicationReference", "desc", both),
        );
        assert.deepEqual(
          (await list(reviewerA, { fundingRoundId: roundIds[0], sort: "organizationName" })).ids,
          expected("organizationName", "asc", fixtures.filter((fixture) => fixture.round === 1)),
        );
        assert.deepEqual(
          (await list(reviewerA, { search: `APP-${referenceFixture.applicationId.toUpperCase()}`, fundingRoundId: roundIds[1], status: U })).ids,
          expected("dueDate", "asc", fixtures.filter((fixture) => fixture.applicationId === referenceFixture.applicationId && fixture.round === 2 && fixture.status === U)),
        );

        // Empty filters from the GET form behave as omitted filters.
        assert.deepEqual(
          (await list(reviewerA, { fundingRoundId: "", status: "", search: "" })).ids,
          defaults.ids,
        );

        // Pagination over tied due dates: no duplicates or gaps, stable, correct totals.
        const pages = [];
        for (const page of [1, 2, 3, 4]) {
          pages.push(await list(reviewerA, { pageSize: "2", page: String(page) }));
        }
        assert.deepEqual(pages.flatMap((entry) => entry.ids), expected("dueDate", "asc"));
        assert.equal(new Set(pages.flatMap((entry) => entry.ids)).size, fixtures.length);
        assert.ok(pages.every((entry) => entry.total === fixtures.length));
        assert.equal(Math.ceil(pages[0].total / pages[0].query.pageSize), 3);
        assert.deepEqual(pages[3].ids, []);
        const again = await list(reviewerA, { pageSize: "2", page: "2" });
        assert.deepEqual(again.ids, pages[1].ids);

        throw new RollbackProbe("Leave no reviewer list fixtures in the database.");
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
