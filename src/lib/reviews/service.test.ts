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
  type AssignmentRecord,
  type CompletedReviewForOwner,
  type ProgramOfficerNotification,
  type ReviewApplication,
  type ReviewRecord,
  type ReviewRepository,
  type ReviewTransaction,
  type TimelineEventInput,
} from "./service";
import type {
  ReviewCompletionInput,
  ReviewDraftInput,
} from "./validation";

const reviewerId = "00000000-0000-4000-8000-000000000010";
const ownerId = "00000000-0000-4000-8000-000000000020";
const otherOwnerId = "00000000-0000-4000-8000-000000000021";
const applicationId = "00000000-0000-4000-8000-000000000030";

function createApplication(
  options: {
    ownerId?: string;
    status?: ApplicationStatus;
    archived?: boolean;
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

function createMemoryRepository(options: {
  assignments?: AssignmentRecord[];
  reviews?: ReviewRecord[];
  conflicts?: string[];
  failTimeline?: boolean;
  failNotification?: boolean;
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
  let nextRecord = 1;
  const notificationFailures = options.failNotification ?? false;
  const timelineFailures = options.failTimeline ?? false;

  function clone<T>(value: T): T {
    return structuredClone(value);
  }

  const repository: ReviewRepository = {
    async listReviewerAssignments(id) {
      return state.assignments
        .filter(
          (assignment) =>
            assignment.reviewerId === id &&
            assignment.removedAt === null &&
            assignment.completedAt === null &&
            (assignment.application.status === ApplicationStatus.ASSIGNED ||
              assignment.application.status === ApplicationStatus.UNDER_REVIEW) &&
            !state.conflicts.includes(`${assignment.applicationId}:${id}`),
        )
        .map((assignment) => ({
          ...clone(assignment),
          review:
            clone(
              state.reviews.find(
                (review) =>
                  review.applicationId === assignment.applicationId &&
                  review.reviewerId === id,
              ) ?? null,
            ),
        }));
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
      return {
        ...clone(assignment),
        review:
          clone(
            state.reviews.find(
              (review) =>
                review.applicationId === appId && review.reviewerId === id,
            ) ?? null,
          ),
      };
    },
    async listReviewerCompletedReviews(id) {
      return state.reviews
        .filter(
          (review) =>
            review.reviewerId === id &&
            review.status === ReviewStatus.COMPLETED &&
            !state.conflicts.includes(`${review.applicationId}:${id}`),
        )
        .map((review) => ({
          ...clone(review),
          application: {
            id: applicationId,
            organizationName: "Evergreen Foundation",
            archivedAt: null,
            fundingRound: createApplication().fundingRound,
          },
        }));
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
    reviews: [review],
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

  assert.equal((await service.listReviewerAssignments(reviewerId)).length, 1);
  assert.ok(await service.getReviewerAssignment(applicationId, reviewerId));
  assert.equal(
    await service.getReviewerAssignment("unknown-application", reviewerId),
    null,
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

  assert.equal((await service.listReviewerAssignments(reviewerId)).length, 1);
});

test("blocks all review access immediately after a COI is recorded", async () => {
  const memory = createMemoryRepository({
    conflicts: [`${applicationId}:${reviewerId}`],
  });
  const service = createReviewService(memory.repository);

  assert.deepEqual(await service.listReviewerAssignments(reviewerId), []);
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
  assert.deepEqual(await service.listReviewerAssignments(reviewerId), []);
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
