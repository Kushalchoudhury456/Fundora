import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  ReviewStatus,
  TimelineEventType,
} from "@/generated/prisma/enums";
import {
  assertNoConflictForAssignment,
  ConflictPreventsAssignmentError,
  lockApplicationAndReviewer,
} from "./assignment-eligibility";
import {
  createReviewService,
  DuplicateConflictDeclarationError,
  ReviewAlreadyCompletedError,
  ReviewAssignmentNotFoundError,
  ReviewConflictAccessError,
  ReviewExportProgramOfficerRequiredError,
  ReviewExportTooLargeError,
  toReviewerAssignment,
  toReviewerCompletedReview,
  MAX_EXPORT_ROWS,
  type AssignmentRecord,
  type CompletedReviewExportRow,
  type CompletedReviewForOwner,
  type ProgramOfficerNotification,
  type ReviewApplication,
  type ReviewRecord,
  type ReviewRepository,
  type ReviewTransaction,
  type TimelineEventInput,
} from "./service";
import { redactApplicantIdentity } from "./identity-masking";
import type {
  ReviewCompletionInput,
  ReviewDraftInput,
  ReviewerAssignmentListQuery,
} from "./validation";
import { parseReviewerAssignmentListQuery, ReviewInputValidationError } from "./validation";

function listQuery(
  overrides: Partial<ReviewerAssignmentListQuery> = {},
): ReviewerAssignmentListQuery {
  return {
    ...parseReviewerAssignmentListQuery(new URLSearchParams()),
    ...overrides,
  };
}

function activeList(
  service: ReturnType<typeof createReviewService>,
  id: string,
  overrides: Partial<ReviewerAssignmentListQuery> = {},
) {
  return service.listReviewerAssignments(id, listQuery(overrides));
}

const reviewerId = "00000000-0000-4000-8000-000000000010";
const ownerId = "00000000-0000-4000-8000-000000000020";
const otherOwnerId = "00000000-0000-4000-8000-000000000021";
const applicationId = "00000000-0000-4000-8000-000000000030";

function createApplication(
  options: {
    ownerId?: string;
    status?: ApplicationStatus;
    archived?: boolean;
    blindReviewEnabled?: boolean;
  } = {},
): ReviewApplication {
  return {
    id: applicationId,
    organizationName: "Evergreen Foundation",
    contactEmail: "grants@example.test",
    amountRequested: "125000.00",
    submissionDate: "2026-12-01",
    status: options.status ?? ApplicationStatus.ASSIGNED,
    archivedAt: options.archived ? "2026-12-06T12:00:00.000Z" : null,
    ownerId: options.ownerId ?? ownerId,
    fundingRound: {
      id: "00000000-0000-4000-8000-000000000040",
      name: "2026 Community Grants",
      blindReviewEnabled: options.blindReviewEnabled ?? false,
    },
  };
}

function createAssignment(
  options: {
    id?: string;
    reviewerId?: string;
    application?: ReviewApplication;
    removedAt?: string | null;
    completedAt?: string | null;
  } = {},
): AssignmentRecord {
  return {
    id: options.id ?? "00000000-0000-4000-8000-000000000050",
    applicationId,
    reviewerId: options.reviewerId ?? reviewerId,
    dueDate: "2026-12-20",
    assignedAt: "2026-12-01T10:00:00.000Z",
    removedAt: options.removedAt ?? null,
    completedAt: options.completedAt ?? null,
    application: options.application ?? createApplication(),
  };
}

function createReview(
  options: Partial<ReviewRecord> = {},
): ReviewRecord {
  return {
    id: "00000000-0000-4000-8000-000000000060",
    applicationId,
    reviewerId,
    impactScore: null,
    feasibilityScore: null,
    budgetJustificationScore: null,
    comments: null,
    status: ReviewStatus.DRAFT,
    createdAt: "2026-12-01T11:00:00.000Z",
    updatedAt: "2026-12-01T11:00:00.000Z",
    completedAt: null,
    ...options,
  };
}

type ExportFixture = {
  ownerId: string;
  fundingRoundId: string;
  status: ReviewStatus;
  row: CompletedReviewExportRow;
};

const roundA = "00000000-0000-4000-8000-0000000000a1";
const roundB = "00000000-0000-4000-8000-0000000000b2";

function exportFixture(
  index: number,
  overrides: Partial<ExportFixture> = {},
): ExportFixture {
  return {
    ownerId,
    fundingRoundId: roundA,
    status: ReviewStatus.COMPLETED,
    row: {
      applicationId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      organizationName: `Organization ${index}`,
      fundingRoundName: "Round A",
      reviewerName: "Reviewer One",
      impactScore: 4,
      feasibilityScore: 3,
      budgetJustificationScore: 5,
      comments: "Solid proposal.",
      completedAt: "2026-12-07T11:30:00.000Z",
    },
    ...overrides,
  };
}

function createMemoryRepository(options: {
  assignments?: AssignmentRecord[];
  reviews?: ReviewRecord[];
  conflicts?: string[];
  failTimeline?: boolean;
  failNotification?: boolean;
  exportFixtures?: ExportFixture[];
  activeProgramOfficers?: string[];
} = {}) {
  type MemoryState = {
    assignments: AssignmentRecord[];
    reviews: ReviewRecord[];
    conflicts: string[];
    events: TimelineEventInput[];
    notifications: ProgramOfficerNotification[];
  };
  let state: MemoryState = {
    assignments: options.assignments ?? [createAssignment()],
    reviews: options.reviews ?? [],
    conflicts: options.conflicts ?? [],
    events: [],
    notifications: [],
  };
  const lockOrder: string[] = [];
  const exportCalls: Array<{
    programOfficerId: string;
    fundingRoundId?: string;
    limit: number;
  }> = [];
  let nextRecord = 1;
  const notificationFailures = options.failNotification ?? false;
  const timelineFailures = options.failTimeline ?? false;

  function clone<T>(value: T): T {
    return structuredClone(value);
  }

  const repository: ReviewRepository = {
    async listReviewerAssignments(id, query) {
      const eligible = state.assignments.filter(
        (assignment) =>
          assignment.reviewerId === id &&
          assignment.removedAt === null &&
          assignment.completedAt === null &&
          (assignment.application.status === ApplicationStatus.ASSIGNED ||
            assignment.application.status === ApplicationStatus.UNDER_REVIEW) &&
          !state.conflicts.includes(`${assignment.applicationId}:${id}`),
      );
      // In-memory simulation of the database filter, order and paging.
      const matching = eligible.filter(
        (assignment) => {
          const search = query.search.trim();
          const referenceSearch = search.replace(/^APP-/i, "").toLowerCase();
          const matchesSearch =
            !search ||
            assignment.application.id.toLowerCase() === referenceSearch ||
            (!assignment.application.fundingRound.blindReviewEnabled &&
              [
                assignment.application.organizationName,
                assignment.application.contactEmail,
              ].some((value) => value.toLowerCase().includes(search.toLowerCase())));
          return (
            (!query.status || assignment.application.status === query.status) &&
            (!query.fundingRoundId ||
              assignment.application.fundingRound.id === query.fundingRoundId) &&
            matchesSearch
          );
        },
      );
      const allowOrganizationSort =
        query.sort === "organizationName" &&
        matching.every(
          (assignment) =>
            !assignment.application.fundingRound.blindReviewEnabled,
        );
      const key = (assignment: AssignmentRecord) =>
        query.sort === "applicationReference"
          ? assignment.application.id
          : query.sort === "organizationName"
            ? allowOrganizationSort
              ? assignment.application.organizationName.toLowerCase()
              : assignment.application.id
          : query.sort === "dueDate"
            ? assignment.dueDate
            : query.sort === "assignedAt"
              ? assignment.assignedAt
              : ["ASSIGNED", "UNDER_REVIEW"].indexOf(assignment.application.status);
      const ordered = [...matching].sort((left, right) => {
        const a = key(left);
        const b = key(right);
        const primary = a < b ? -1 : a > b ? 1 : 0;
        return (query.direction === "asc" ? primary : -primary) ||
          (left.id < right.id ? -1 : 1);
      });
      const start = (query.page - 1) * query.pageSize;
      return {
        total: ordered.length,
        fundingRounds: [],
        assignments: ordered
          .slice(start, start + query.pageSize)
          .map((assignment) =>
            toReviewerAssignment(
              clone(assignment),
              clone(
                state.reviews.find(
                  (review) =>
                    review.applicationId === assignment.applicationId &&
                    review.reviewerId === id,
                ) ?? null,
              ),
            ),
          ),
      };
    },
    async getReviewerAssignment(appId, id) {
      const assignment = state.assignments.find(
        (candidate) =>
          candidate.applicationId === appId &&
          candidate.reviewerId === id &&
          candidate.removedAt === null &&
          candidate.completedAt === null &&
          (candidate.application.status === ApplicationStatus.ASSIGNED ||
            candidate.application.status === ApplicationStatus.UNDER_REVIEW) &&
          !state.conflicts.includes(`${appId}:${id}`),
      );
      if (!assignment) {
        return null;
      }
      return toReviewerAssignment(
        clone(assignment),
        clone(
          state.reviews.find(
            (review) =>
              review.applicationId === appId && review.reviewerId === id,
          ) ?? null,
        ),
      );
    },
    async listReviewerCompletedReviews(id) {
      return state.reviews
        .filter(
          (review) =>
            review.reviewerId === id &&
            review.status === ReviewStatus.COMPLETED &&
            !state.conflicts.includes(`${review.applicationId}:${id}`),
        )
        .map((review) => {
          const application =
            state.assignments.find(
              (assignment) => assignment.applicationId === review.applicationId,
            )?.application ?? createApplication();
          return toReviewerCompletedReview(clone(review), application);
        });
    },
    async listOwnedApplicationCompletedReviews(appId, programOfficerId) {
      const assignment = state.assignments.find(
        (candidate) =>
          candidate.applicationId === appId &&
          candidate.application.ownerId === programOfficerId,
      );
      if (!assignment) {
        return null;
      }
      return state.reviews
        .filter(
          (review) =>
            review.applicationId === appId &&
            review.status === ReviewStatus.COMPLETED,
        )
        .map((review): CompletedReviewForOwner => ({
          id: review.id,
          impactScore: review.impactScore,
          feasibilityScore: review.feasibilityScore,
          budgetJustificationScore: review.budgetJustificationScore,
          comments: review.comments,
          completedAt: review.completedAt,
          reviewerName: `Reviewer ${review.reviewerId}`,
        }));
    },
    async isActiveProgramOfficer(programOfficerId) {
      return (options.activeProgramOfficers ?? [ownerId]).includes(
        programOfficerId,
      );
    },
    async listCompletedReviewsForExport(programOfficerId, exportOptions) {
      exportCalls.push({ programOfficerId, ...exportOptions });
      return (options.exportFixtures ?? [])
        .filter(
          (fixture) =>
            fixture.status === ReviewStatus.COMPLETED &&
            fixture.ownerId === programOfficerId &&
            (!exportOptions.fundingRoundId ||
              fixture.fundingRoundId === exportOptions.fundingRoundId),
        )
        .slice(0, exportOptions.limit)
        .map((fixture) => clone(fixture.row));
    },
    async listProgramOfficerNotifications(programOfficerId) {
      return clone(
        state.notifications.filter(
          (notification) =>
            notification.applicationId === applicationId &&
            state.assignments.some(
              (assignment) =>
                assignment.applicationId === notification.applicationId &&
                assignment.application.ownerId === programOfficerId,
            ),
        ),
      );
    },
    async markProgramOfficerNotificationRead(id, programOfficerId, readAt) {
      const notification = state.notifications.find(
        (candidate) =>
          candidate.id === id &&
          state.assignments.some(
            (assignment) =>
              assignment.applicationId === candidate.applicationId &&
              assignment.application.ownerId === programOfficerId,
          ),
      );
      if (!notification) {
        return null;
      }
      notification.readAt ??= readAt;
      return clone(notification);
    },
    async transaction<T>(
      work: (transaction: ReviewTransaction) => Promise<T>,
    ): Promise<T> {
      const working = clone(state);
      const transaction: ReviewTransaction = {
        async lockApplication(id) {
          assert.equal(id, applicationId);
          lockOrder.push("application");
        },
        async lockReviewer(id) {
          assert.equal(id, reviewerId);
          lockOrder.push("reviewer");
        },
        async hasConflictDeclaration(appId, id) {
          return working.conflicts.includes(`${appId}:${id}`);
        },
        async findActiveAssignment(appId, id) {
          const assignment = working.assignments.find(
            (candidate) =>
              candidate.applicationId === appId &&
              candidate.reviewerId === id &&
              candidate.removedAt === null &&
              candidate.completedAt === null,
          );
          return assignment ? clone(assignment) : null;
        },
        async findCompletedAssignment(appId, id) {
          const assignment = working.assignments
            .filter(
              (candidate) =>
                candidate.applicationId === appId &&
                candidate.reviewerId === id &&
                candidate.removedAt === null &&
                candidate.completedAt !== null,
            )
            .sort((left, right) =>
              (right.completedAt ?? "").localeCompare(left.completedAt ?? ""),
            )[0];
          return assignment ? clone(assignment) : null;
        },
        async findReview(appId, id) {
          const review = working.reviews.find(
            (candidate) =>
              candidate.applicationId === appId &&
              candidate.reviewerId === id,
          );
          return review ? clone(review) : null;
        },
        async createReview(appId, id, data, status, completedAt) {
          if (
            working.reviews.some(
              (review) =>
                review.applicationId === appId && review.reviewerId === id,
            )
          ) {
            throw new Error("Unique review constraint.");
          }
          const now = "2026-12-07T12:00:00.000Z";
          const created = createReview({
            id: `review-${nextRecord++}`,
            applicationId: appId,
            reviewerId: id,
            ...data,
            status: status ?? ReviewStatus.DRAFT,
            createdAt: now,
            updatedAt: now,
            completedAt: completedAt ?? null,
          });
          working.reviews.push(created);
          return clone(created);
        },
        async updateDraftReview(reviewId, data) {
          const review = working.reviews.find(
            (candidate) => candidate.id === reviewId,
          );
          assert.ok(review);
          assert.equal(review.status, ReviewStatus.DRAFT);
          Object.assign(review, data, {
            updatedAt: "2026-12-07T12:01:00.000Z",
          });
          return clone(review);
        },
        async updateDraftAsCompleted(reviewId, data, completedAt) {
          const review = working.reviews.find(
            (candidate) => candidate.id === reviewId,
          );
          assert.ok(review);
          assert.equal(review.status, ReviewStatus.DRAFT);
          Object.assign(review, data, {
            comments: data.comments.trim(),
            status: ReviewStatus.COMPLETED,
            completedAt,
            updatedAt: completedAt,
          });
          return clone(review);
        },
        async completeAssignment(id, completedAt) {
          const assignment = working.assignments.find(
            (candidate) =>
              candidate.id === id &&
              candidate.removedAt === null &&
              candidate.completedAt === null,
          );
          if (!assignment) {
            return false;
          }
          assignment.completedAt = completedAt;
          return true;
        },
        async removeActiveAssignment(id, removedAt) {
          const assignment = working.assignments.find(
            (candidate) =>
              candidate.id === id &&
              candidate.removedAt === null &&
              candidate.completedAt === null,
          );
          if (!assignment) {
            return false;
          }
          assignment.removedAt = removedAt;
          return true;
        },
        async createConflictDeclaration(data) {
          const key = `${data.applicationId}:${data.reviewerId}`;
          if (working.conflicts.includes(key)) {
            throw new Error("Unique conflict constraint.");
          }
          working.conflicts.push(key);
          return {
            id: `conflict-${nextRecord++}`,
            createdAt: "2026-12-07T12:02:00.000Z",
          };
        },
        async createTimelineEvent(event) {
          if (timelineFailures) {
            throw new Error("Timeline unavailable.");
          }
          working.events.push(clone(event));
        },
        async createNotification(data) {
          if (notificationFailures) {
            throw new Error("Notification unavailable.");
          }
          const notification: ProgramOfficerNotification = {
            id: `notification-${nextRecord++}`,
            applicationId: data.applicationId,
            message: data.message,
            createdAt: "2026-12-07T12:02:00.000Z",
            readAt: null,
            application: { organizationName: "Evergreen Foundation" },
          };
          working.notifications.push(notification);
          return clone(notification);
        },
      };

      const result = await work(transaction);
      state = working;
      return result;
    },
  };

  return {
    repository,
    lockOrder,
    exportCalls,
    get state() {
      return clone(state);
    },
  };
}

const completedInput: ReviewCompletionInput = {
  impactScore: 4,
  feasibilityScore: 3,
  budgetJustificationScore: 5,
  comments: "Clear impact and an achievable plan.",
};
const draftInput: ReviewDraftInput = {
  impactScore: 4,
  feasibilityScore: null,
  budgetJustificationScore: null,
  comments: "Partial assessment.",
};

test("saves and resumes one editable draft for an active assignment", async () => {
  const memory = createMemoryRepository();
  const service = createReviewService(memory.repository);

  const created = await service.saveDraft(reviewerId, applicationId, draftInput);
  const updated = await service.saveDraft(reviewerId, applicationId, {
    ...draftInput,
    feasibilityScore: 2,
  });

  assert.equal(created.id, updated.id);
  assert.equal(updated.feasibilityScore, 2);
  assert.equal(memory.state.reviews.length, 1);
  assert.deepEqual(memory.lockOrder, [
    "application",
    "reviewer",
    "application",
    "reviewer",
  ]);
});

test("completion updates the review and assignment atomically and prevents edits", async () => {
  const memory = createMemoryRepository();
  const service = createReviewService(memory.repository);
  const review = await service.completeReview(
    reviewerId,
    applicationId,
    completedInput,
  );

  assert.deepEqual(memory.lockOrder, ["application", "reviewer"]);
  assert.equal(review.status, ReviewStatus.COMPLETED);
  assert.ok(review.completedAt);
  assert.ok(memory.state.assignments[0].completedAt);
  assert.equal(
    memory.state.assignments[0].application.status,
    ApplicationStatus.ASSIGNED,
  );
  const activeMemory = createMemoryRepository({
    reviews: memory.state.reviews,
  });
  const activeService = createReviewService(activeMemory.repository);
  await assert.rejects(
    activeService.saveDraft(reviewerId, applicationId, draftInput),
    ReviewAlreadyCompletedError,
  );
  await assert.rejects(
    activeService.completeReview(reviewerId, applicationId, completedInput),
    ReviewAlreadyCompletedError,
  );
});

test("a DRAFT survives removal and is resumed and completed under a new assignment episode", async () => {
  const draft = createReview({ comments: "Started before removal.", impactScore: 3 });
  const removed = createAssignment({
    id: "00000000-0000-4000-8000-000000000050",
    removedAt: "2026-12-05T10:00:00.000Z",
  });
  const reassigned = createAssignment({
    id: "00000000-0000-4000-8000-000000000051",
  });

  // After removal alone, the reviewer has no active episode and cannot edit the draft.
  const afterRemoval = createMemoryRepository({
    assignments: [removed],
    reviews: [draft],
  });
  await assert.rejects(
    createReviewService(afterRemoval.repository).saveDraft(
      reviewerId,
      applicationId,
      draftInput,
    ),
    ReviewAssignmentNotFoundError,
  );
  assert.deepEqual(afterRemoval.state.reviews, [draft]);

  // Once the same reviewer holds a new active episode, the existing row is reused.
  const memory = createMemoryRepository({
    assignments: [removed, reassigned],
    reviews: [draft],
  });
  const service = createReviewService(memory.repository);
  const saved = await service.saveDraft(reviewerId, applicationId, draftInput);
  assert.equal(saved.id, draft.id);
  assert.equal(saved.status, ReviewStatus.DRAFT);

  const completed = await service.completeReview(
    reviewerId,
    applicationId,
    completedInput,
  );
  const state = memory.state;
  assert.equal(completed.id, draft.id);
  assert.equal(completed.status, ReviewStatus.COMPLETED);
  assert.equal(state.reviews.length, 1);
  assert.equal(state.assignments.find((a) => a.id === removed.id)?.completedAt, null);
  assert.ok(state.assignments.find((a) => a.id === reassigned.id)?.completedAt);
});

test("rolls completion back when the assignment episode cannot be completed", async () => {
  const assignment = createAssignment({ removedAt: "2026-12-07T11:00:00.000Z" });
  const memory = createMemoryRepository({ assignments: [assignment] });
  const service = createReviewService(memory.repository);

  await assert.rejects(
    service.completeReview(reviewerId, applicationId, completedInput),
    ReviewAssignmentNotFoundError,
  );
  assert.equal(memory.state.reviews.length, 0);
});

test("restricts application access to eligible active assignments", async () => {
  const assigned = createAssignment();
  const removed = createAssignment({
    id: "removed-assignment",
    application: createApplication({ status: ApplicationStatus.ASSIGNED }),
    removedAt: "2026-12-07T11:00:00.000Z",
  });
  const submitted = createAssignment({
    id: "submitted-assignment",
    application: createApplication({ status: ApplicationStatus.SUBMITTED }),
  });
  const memory = createMemoryRepository({
    assignments: [assigned, removed, submitted],
  });
  const service = createReviewService(memory.repository);

  assert.equal((await activeList(service, reviewerId)).assignments.length, 1);
  assert.ok(await service.getReviewerAssignment(applicationId, reviewerId));
  assert.equal(
    await service.getReviewerAssignment("unknown-application", reviewerId),
    null,
  );
});

test("blind-review projections mask identifiers and isolate each reviewer's work", async () => {
  const otherReviewerId = "00000000-0000-4000-8000-000000000011";
  const ownDraft = createReview({
    comments: "Evergreen Foundation can be reached at grants@example.test.",
  });
  const otherDraft = createReview({
    id: "00000000-0000-4000-8000-000000000062",
    reviewerId: otherReviewerId,
    comments: "Peer draft.",
  });
  const ownCompleted = createReview({
    status: ReviewStatus.COMPLETED,
    impactScore: 4,
    feasibilityScore: 3,
    budgetJustificationScore: 5,
    comments: "Evergreen Foundation can be reached at grants@example.test.",
    completedAt: "2026-12-07T11:30:00.000Z",
  });
  const otherCompleted = createReview({
    id: "00000000-0000-4000-8000-000000000061",
    reviewerId: otherReviewerId,
    status: ReviewStatus.COMPLETED,
    impactScore: 1,
    feasibilityScore: 2,
    budgetJustificationScore: 3,
    comments: "Private peer review.",
    completedAt: "2026-12-07T11:31:00.000Z",
  });
  const activeMemory = createMemoryRepository({
    assignments: [
      createAssignment({
        application: createApplication({ blindReviewEnabled: true }),
      }),
      createAssignment({
        id: "other-reviewer-assignment",
        reviewerId: otherReviewerId,
        application: createApplication({ blindReviewEnabled: true }),
      }),
    ],
    reviews: [ownDraft, otherDraft],
  });
  const service = createReviewService(activeMemory.repository);

  const active = await activeList(service, reviewerId);
  assert.equal(active.assignments.length, 1);
  const assignment = active.assignments[0];
  assert.equal(
    assignment.application.reference,
    `APP-${applicationId.toUpperCase()}`,
  );
  assert.equal(assignment.review?.comments, "[redacted] can be reached at [redacted].");
  assert.doesNotMatch(JSON.stringify(assignment), /Evergreen Foundation|grants@example\.test|ownerId|reviewerId|contactEmail/);

  const completedMemory = createMemoryRepository({
    assignments: [
      createAssignment({
        completedAt: ownCompleted.completedAt,
        application: createApplication({ blindReviewEnabled: true }),
      }),
      createAssignment({
        id: "other-reviewer-completed-assignment",
        reviewerId: otherReviewerId,
        completedAt: otherCompleted.completedAt,
        application: createApplication({ blindReviewEnabled: true }),
      }),
    ],
    reviews: [ownCompleted, otherCompleted],
  });
  const completed = await createReviewService(completedMemory.repository)
    .listReviewerCompletedReviews(reviewerId);
  assert.equal(completed.length, 1);
  assert.equal(completed[0].comments, "[redacted] can be reached at [redacted].");
  assert.equal(completed[0].application.reference, `APP-${applicationId.toUpperCase()}`);
  assert.doesNotMatch(JSON.stringify(completed), /Evergreen Foundation|grants@example\.test|reviewerId|contactEmail|ownerId/);
  assert.equal(completedMemory.state.reviews[0].comments, ownCompleted.comments);
  assert.equal(completedMemory.state.reviews[1].comments, otherCompleted.comments);

  assert.equal(
    redactApplicantIdentity("Contact Alice Applicant at grants@example.test.", {
      contactName: "Alice Applicant",
      contactEmail: "grants@example.test",
    }),
    "Contact [redacted] at [redacted].",
  );
});

test("non-blind rounds preserve applicant identity and allow identity search and sorting", async () => {
  const memory = createMemoryRepository({
    assignments: [
      createAssignment({
        application: createApplication({ blindReviewEnabled: false }),
      }),
      createAssignment({
        id: "second-assignment",
        application: {
          ...createApplication({ blindReviewEnabled: false }),
          id: "00000000-0000-4000-8000-000000000031",
          organizationName: "Alder Community Fund",
          contactEmail: "contact@alder.example",
        },
      }),
    ],
  });
  const service = createReviewService(memory.repository);

  const listed = await activeList(service, reviewerId, { pageSize: 10 });
  assert.equal(
    listed.assignments[0].application.organizationName,
    "Evergreen Foundation",
  );
  assert.equal(
    listed.assignments[0].application.contactEmail,
    "grants@example.test",
  );
  assert.equal("ownerId" in listed.assignments[0].application, false);
  assert.deepEqual(
    (await activeList(service, reviewerId, { search: "ALDER Community" }))
      .assignments.map((entry) => entry.application.organizationName),
    ["Alder Community Fund"],
  );
  assert.deepEqual(
    (await activeList(service, reviewerId, { sort: "organizationName" }))
      .assignments.map((entry) => entry.application.organizationName),
    ["Alder Community Fund", "Evergreen Foundation"],
  );
});

test("allows existing assigned work on archived applications", async () => {
  const memory = createMemoryRepository({
    assignments: [
      createAssignment({
        application: createApplication({
          status: ApplicationStatus.UNDER_REVIEW,
          archived: true,
        }),
      }),
    ],
  });
  const service = createReviewService(memory.repository);

  assert.equal((await activeList(service, reviewerId)).assignments.length, 1);
});

test("blocks all review access immediately after a COI is recorded", async () => {
  const memory = createMemoryRepository({
    conflicts: [`${applicationId}:${reviewerId}`],
  });
  const service = createReviewService(memory.repository);

  assert.deepEqual((await activeList(service, reviewerId)).assignments, []);
  assert.equal(await service.getReviewerAssignment(applicationId, reviewerId), null);
  await assert.rejects(
    service.saveDraft(reviewerId, applicationId, draftInput),
    ReviewConflictAccessError,
  );
});

test("COI removes only the incomplete assignment and preserves its draft", async () => {
  const draft = createReview();
  const memory = createMemoryRepository({ reviews: [draft] });
  const service = createReviewService(memory.repository);

  const result = await service.declareConflict(
    reviewerId,
    applicationId,
    "I have a close relationship with the applicant.",
  );
  const state = memory.state;

  assert.deepEqual(memory.lockOrder, ["application", "reviewer"]);
  assert.equal(result.assignmentRemoved, true);
  assert.ok(state.assignments[0].removedAt);
  assert.equal(state.assignments[0].completedAt, null);
  assert.equal(state.reviews[0].id, draft.id);
  assert.equal(state.reviews[0].comments, draft.comments);
  assert.deepEqual(
    state.events.map((event) => event.eventType),
    [TimelineEventType.CONFLICT_DECLARED, TimelineEventType.REVIEWER_REMOVED],
  );
  assert.equal(state.events[0].actorId, reviewerId);
  assert.deepEqual(state.events[0].payload, {
    conflictDeclarationId: "conflict-1",
  });
  assert.equal(state.notifications.length, 1);
  assert.match(state.notifications[0].message, /conflict of interest/);
  assert.deepEqual((await activeList(service, reviewerId)).assignments, []);
});

test("COI after completion preserves the completed review and assignment episode", async () => {
  const completedAt = "2026-12-07T11:30:00.000Z";
  const completedAssignment = createAssignment({ completedAt });
  const completedReview = createReview({
    status: ReviewStatus.COMPLETED,
    impactScore: 4,
    feasibilityScore: 3,
    budgetJustificationScore: 5,
    comments: "Completed assessment.",
    completedAt,
  });
  const memory = createMemoryRepository({
    assignments: [completedAssignment],
    reviews: [completedReview],
  });
  const service = createReviewService(memory.repository);

  const result = await service.declareConflict(
    reviewerId,
    applicationId,
    "I discovered a conflict after submitting.",
  );
  const state = memory.state;

  assert.equal(result.assignmentRemoved, false);
  assert.equal(state.assignments[0].removedAt, null);
  assert.equal(state.assignments[0].completedAt, completedAt);
  assert.deepEqual(state.reviews[0], completedReview);
  assert.deepEqual(
    state.events.map((event) => event.eventType),
    [TimelineEventType.CONFLICT_DECLARED],
  );
  assert.equal(state.notifications.length, 1);
  assert.deepEqual(await service.listReviewerCompletedReviews(reviewerId), []);
});

test("rejects a duplicate COI without adding history or notifications", async () => {
  const memory = createMemoryRepository();
  const service = createReviewService(memory.repository);
  await service.declareConflict(reviewerId, applicationId, "Initial reason.");

  await assert.rejects(
    service.declareConflict(reviewerId, applicationId, "Duplicate reason."),
    DuplicateConflictDeclarationError,
  );
  assert.equal(memory.state.events.length, 2);
  assert.equal(memory.state.notifications.length, 1);
});

test("rolls back the declaration and assignment removal if timeline or notification fails", async () => {
  for (const options of [{ failTimeline: true }, { failNotification: true }]) {
    const memory = createMemoryRepository(options);
    const service = createReviewService(memory.repository);
    await assert.rejects(
      service.declareConflict(reviewerId, applicationId, "Conflict reason."),
    );
    assert.equal(memory.state.conflicts.length, 0);
    assert.equal(memory.state.assignments[0].removedAt, null);
    assert.equal(memory.state.events.length, 0);
    assert.equal(memory.state.notifications.length, 0);
  }
});

test("Program Officers see completed reviews only for applications they own", async () => {
  const completedReview = createReview({
    status: ReviewStatus.COMPLETED,
    impactScore: 4,
    feasibilityScore: 3,
    budgetJustificationScore: 5,
    comments: "Completed assessment.",
    completedAt: "2026-12-07T11:30:00.000Z",
  });
  const memory = createMemoryRepository({ reviews: [completedReview] });
  const service = createReviewService(memory.repository);

  const owned = await service.listOwnedApplicationCompletedReviews(
    applicationId,
    ownerId,
  );
  const notOwned = await service.listOwnedApplicationCompletedReviews(
    applicationId,
    otherOwnerId,
  );
  assert.equal(owned?.length, 1);
  assert.equal(owned?.[0].reviewerName, `Reviewer ${reviewerId}`);
  assert.equal(notOwned, null);
});

test("export requires an active Program Officer and reads nothing otherwise", async () => {
  const memory = createMemoryRepository({
    exportFixtures: [exportFixture(1)],
  });
  const service = createReviewService(memory.repository);

  const rows = await service.exportCompletedReviews(ownerId);
  assert.equal(rows.length, 1);

  for (const unknownId of [otherOwnerId, reviewerId, "not-a-uuid"]) {
    await assert.rejects(
      service.exportCompletedReviews(unknownId),
      ReviewExportProgramOfficerRequiredError,
    );
  }
  assert.equal(memory.exportCalls.length, 1);
});

test("export is scoped to the session owner and excludes drafts", async () => {
  const memory = createMemoryRepository({
    exportFixtures: [
      exportFixture(1),
      exportFixture(2, { status: ReviewStatus.DRAFT }),
      exportFixture(3, { ownerId: otherOwnerId }),
    ],
    activeProgramOfficers: [ownerId, otherOwnerId],
  });
  const service = createReviewService(memory.repository);

  const rows = await service.exportCompletedReviews(ownerId);
  assert.deepEqual(
    rows.map((row) => row.organizationName),
    ["Organization 1"],
  );
  assert.equal(memory.exportCalls[0].programOfficerId, ownerId);
});

test("export applies an optional funding-round filter", async () => {
  const memory = createMemoryRepository({
    exportFixtures: [
      exportFixture(1),
      exportFixture(2, { fundingRoundId: roundB }),
    ],
  });
  const service = createReviewService(memory.repository);

  assert.equal((await service.exportCompletedReviews(ownerId)).length, 2);
  const filtered = await service.exportCompletedReviews(ownerId, roundB);
  assert.deepEqual(
    filtered.map((row) => row.organizationName),
    ["Organization 2"],
  );
  assert.equal(memory.exportCalls[1].fundingRoundId, roundB);
});

test("export rejects an invalid funding-round ID before querying", async () => {
  const memory = createMemoryRepository({ exportFixtures: [exportFixture(1)] });
  const service = createReviewService(memory.repository);

  for (const invalid of ["", "abc", "00000000-0000-4000-8000-00000000000g"]) {
    await assert.rejects(
      service.exportCompletedReviews(ownerId, invalid),
      (error: unknown) =>
        error instanceof ReviewInputValidationError &&
        "fundingRoundId" in error.fieldErrors,
    );
  }
  assert.equal(memory.exportCalls.length, 0);
});

test("export returns an empty list when there is nothing to export", async () => {
  const memory = createMemoryRepository();
  const rows = await createReviewService(memory.repository).exportCompletedReviews(
    ownerId,
  );
  assert.deepEqual(rows, []);
});

test("export accepts exactly 5000 rows and rejects 5001 without truncating", async () => {
  const fixtures = (count: number) =>
    Array.from({ length: count }, (_, index) => exportFixture(index + 1));

  const atLimit = createMemoryRepository({
    exportFixtures: fixtures(MAX_EXPORT_ROWS),
  });
  const accepted = await createReviewService(
    atLimit.repository,
  ).exportCompletedReviews(ownerId);
  assert.equal(accepted.length, MAX_EXPORT_ROWS);
  assert.equal(atLimit.exportCalls[0].limit, MAX_EXPORT_ROWS + 1);

  const overLimit = createMemoryRepository({
    exportFixtures: fixtures(MAX_EXPORT_ROWS + 1),
  });
  await assert.rejects(
    createReviewService(overLimit.repository).exportCompletedReviews(ownerId),
    ReviewExportTooLargeError,
  );
});

test("Program Officer notifications are owner-scoped and can be marked read", async () => {
  const memory = createMemoryRepository();
  const service = createReviewService(memory.repository);
  await service.declareConflict(reviewerId, applicationId, "Conflict reason.");

  const owned = await service.listProgramOfficerNotifications(ownerId);
  const otherOwner = await service.listProgramOfficerNotifications(otherOwnerId);
  assert.equal(owned.length, 1);
  assert.deepEqual(otherOwner, []);

  const read = await service.markProgramOfficerNotificationRead(
    owned[0].id,
    ownerId,
  );
  assert.ok(read?.readAt);
  assert.equal(
    await service.markProgramOfficerNotificationRead(owned[0].id, otherOwnerId),
    null,
  );
});

test("shared assignment policy rejects a reviewer with an existing COI", async () => {
  const lockOrder: string[] = [];
  const reader = {
    async lockApplication(id: string) {
      assert.equal(id, applicationId);
      lockOrder.push("application");
    },
    async lockReviewer(id: string) {
      assert.equal(id, reviewerId);
      lockOrder.push("reviewer");
    },
    async hasConflictDeclaration(appId: string, id: string) {
      return appId === applicationId && id === reviewerId;
    },
  };

  await lockApplicationAndReviewer(reader, applicationId, reviewerId);
  assert.deepEqual(lockOrder, ["application", "reviewer"]);
  await assert.rejects(
    assertNoConflictForAssignment(reader, applicationId, reviewerId),
    ConflictPreventsAssignmentError,
  );
  await assertNoConflictForAssignment(reader, "other-application", reviewerId);
});

function listedAssignment(
  n: number,
  options: {
    reviewerId?: string;
    name: string;
    dueDate: string;
    assignedAt: string;
    status?: ApplicationStatus;
    roundId?: string;
  },
): AssignmentRecord {
  const base = createAssignment({
    id: `00000000-0000-4000-8000-0000000007${n}0`,
    reviewerId: options.reviewerId,
    application: {
      ...createApplication({ status: options.status }),
      id: `00000000-0000-4000-8000-0000000008${n}0`,
      organizationName: options.name,
      fundingRound: {
        id: options.roundId ?? "00000000-0000-4000-8000-000000000040",
        name: "Round",
        blindReviewEnabled: false,
      },
    },
  });
  return {
    ...base,
    applicationId: `00000000-0000-4000-8000-0000000008${n}0`,
    dueDate: options.dueDate,
    assignedAt: options.assignedAt,
  };
}

test("reviewer assignment list filters, sorts, ties and paginates for the session reviewer only", async () => {
  const otherReviewerId = "00000000-0000-4000-8000-000000000011";
  const roundB = "00000000-0000-4000-8000-000000000041";
  const records = [
    listedAssignment(1, { name: "Beta Trust", dueDate: "2026-12-20", assignedAt: "2026-12-03T10:00:00.000Z" }),
    listedAssignment(2, { name: "Alpha Fund", dueDate: "2026-12-10", assignedAt: "2026-12-01T10:00:00.000Z", status: ApplicationStatus.UNDER_REVIEW }),
    listedAssignment(3, { name: "Gamma Alliance", dueDate: "2026-12-10", assignedAt: "2026-12-02T10:00:00.000Z", roundId: roundB }),
    listedAssignment(4, { name: "Alpha Beta", dueDate: "2026-12-30", assignedAt: "2026-12-02T10:00:00.000Z", status: ApplicationStatus.UNDER_REVIEW, roundId: roundB }),
    listedAssignment(5, { reviewerId: otherReviewerId, name: "Alpha Secret", dueDate: "2026-12-01", assignedAt: "2026-12-01T09:00:00.000Z" }),
    listedAssignment(6, { name: "Alpha Removed", dueDate: "2026-12-05", assignedAt: "2026-12-01T08:00:00.000Z" }),
  ];
  records[5] = { ...records[5], removedAt: "2026-12-04T10:00:00.000Z" };
  const memory = createMemoryRepository({
    assignments: records,
    conflicts: [`${records[2].applicationId}:${otherReviewerId}`],
  });
  const service = createReviewService(memory.repository);
  const id = (n: number) => records[n - 1].id;
  const ids = async (overrides: Partial<ReviewerAssignmentListQuery>) =>
    (await activeList(service, reviewerId, overrides)).assignments.map(
      (assignment) => assignment.id,
    );

  // Default: due date ascending; the equal due dates (2 and 3) fall back to id.
  assert.deepEqual(await ids({}), [id(2), id(3), id(1), id(4)]);
  // Reviewer B sees only their own assignment, and nothing of reviewer A's.
  assert.deepEqual(
    (await activeList(service, otherReviewerId)).assignments.map((entry) => entry.id),
    [id(5)],
  );

  const cases: Array<[ReviewerAssignmentListQuery["sort"], string[]]> = [
    ["applicationReference", [id(1), id(2), id(3), id(4)]],
    ["dueDate", [id(2), id(3), id(1), id(4)]],
    ["assignedAt", [id(2), id(3), id(4), id(1)]],
    ["status", [id(1), id(3), id(2), id(4)]],
  ];
  for (const [sort, ascending] of cases) {
    assert.deepEqual(await ids({ sort, direction: "asc" }), ascending, sort);
  }
  // Descending reverses the primary key only; tied rows keep id ascending.
  assert.deepEqual(await ids({ sort: "dueDate", direction: "desc" }), [id(4), id(1), id(2), id(3)]);
  assert.deepEqual(await ids({ sort: "assignedAt", direction: "desc" }), [id(1), id(3), id(4), id(2)]);
  assert.deepEqual(await ids({ sort: "applicationReference", direction: "desc" }), [id(4), id(3), id(2), id(1)]);
  assert.deepEqual(await ids({ sort: "status", direction: "desc" }), [id(2), id(4), id(1), id(3)]);

  assert.deepEqual(await ids({ search: records[1].applicationId }), [id(2)]);
  assert.deepEqual(await ids({ status: ApplicationStatus.UNDER_REVIEW }), [id(2), id(4)]);
  assert.deepEqual(await ids({ fundingRoundId: roundB }), [id(3), id(4)]);
  assert.deepEqual(
    await ids({ search: records[3].applicationId, fundingRoundId: roundB, sort: "applicationReference", direction: "desc" }),
    [id(4)],
  );

  const first = await activeList(service, reviewerId, { pageSize: 3, sort: "assignedAt" });
  const second = await activeList(service, reviewerId, { pageSize: 3, sort: "assignedAt", page: 2 });
  assert.equal(first.total, 4);
  assert.deepEqual(first.assignments.map((entry) => entry.id), [id(2), id(3), id(4)]);
  assert.deepEqual(second.assignments.map((entry) => entry.id), [id(1)]);
});
