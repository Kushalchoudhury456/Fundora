import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  ReviewStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import {
  ApplicationNotFoundError,
  type ApplicationTimelineEvent,
  type ApplicationStatusUpdate,
  type GrantApplicationRecord,
} from "@/lib/grant-applications/service";
import {
  ConflictPreventsAssignmentError,
} from "@/lib/reviews/assignment-eligibility";
import {
  ArchivedApplicationAssignmentError,
  AssignmentNotDismissibleError,
  AssignmentNotOverdueError,
  AssignmentNotRemovableError,
  AssignmentNotActiveError,
  AssignmentNotFoundError,
  AssignmentRemovalConflictError,
  ApplicationNotAssignableError,
  createAssignmentService,
  DuplicateActiveAssignmentError,
  ProgramOfficerRequiredError,
  ReviewerAssignmentCapacityError,
  ReviewerAlreadyReviewedError,
  ReviewerNotEligibleError,
  type AssignmentDueDateTimelineEvent,
  type AssignmentAlertDismissalData,
  type AssignmentRecord,
  type AssignmentRepository,
  type AssignmentRemovalTimelineEvent,
  type AssignmentTimelineEvent,
  type AssignmentTransaction,
  type AssignmentUser,
  type OverdueAssignmentAlert,
} from "./service";
import {
  BulkAssignmentTooLargeError,
  createBulkAssignmentService,
  type BulkAssignmentRepository,
} from "./bulk-service";

const programOfficerId = "00000000-0000-4000-8000-000000000010";
const otherProgramOfficerId = "00000000-0000-4000-8000-000000000011";
const reviewerId = "00000000-0000-4000-8000-000000000020";
const disabledReviewerId = "00000000-0000-4000-8000-000000000021";
const applicationId = "00000000-0000-4000-8000-000000000030";
const otherApplicationId = "00000000-0000-4000-8000-000000000031";
const dueDateAssignmentId = "00000000-0000-4000-8000-000000000032";
const dueDate = "2026-12-08";
const now = () => new Date("2026-12-07T20:00:00.000Z");

type StoredApplication = {
  ownerId: string;
  record: GrantApplicationRecord;
};

type FixtureAssignment = AssignmentRecord & {
  reviewStatus?: ReviewStatus;
};

function createApplication(
  options: {
    id?: string;
    ownerId?: string;
    status?: ApplicationStatus;
    archivedAt?: string | null;
  } = {},
): StoredApplication {
  const ownerId = options.ownerId ?? programOfficerId;
  return {
    ownerId,
    record: {
      id: options.id ?? applicationId,
      organizationName: "Evergreen Foundation",
      contactEmail: "grants@example.test",
      amountRequested: "125000.00",
      submissionDate: "2026-12-01",
      fundingRoundId: "00000000-0000-4000-8000-000000000040",
      fundingRound: {
        id: "00000000-0000-4000-8000-000000000040",
        name: "2026 Community Grants",
      },
      status: options.status ?? ApplicationStatus.ASSIGNED,
      archivedAt: options.archivedAt ?? null,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
      decisionOutcome: null,
      decidedAt: null,
      decisionRationale: null,
    },
  };
}

function createUser(
  id: string,
  role: UserRole,
  disabledAt: string | null = null,
): AssignmentUser {
  return {
    id,
    displayName: `${role} ${id}`,
    role,
    disabledAt,
  };
}

function createAssignment(
  options: {
    id?: string;
    applicationId?: string;
    reviewerId?: string;
    assignedById?: string;
    removedAt?: string | null;
    completedAt?: string | null;
    dueDate?: string;
    dueDateRevision?: number;
    reviewStatus?: ReviewStatus;
  } = {},
): FixtureAssignment {
  return {
    id: options.id ?? "fixture-assignment",
    applicationId: options.applicationId ?? otherApplicationId,
    reviewerId: options.reviewerId ?? reviewerId,
    reviewerName: `Reviewer ${options.reviewerId ?? reviewerId}`,
    assignedById: options.assignedById ?? programOfficerId,
    dueDate: options.dueDate ?? dueDate,
    dueDateRevision: options.dueDateRevision ?? 1,
    assignedAt: "2026-12-01T10:00:00.000Z",
    removedAt: options.removedAt ?? null,
    completedAt: options.completedAt ?? null,
    ...(options.reviewStatus !== undefined && {
      reviewStatus: options.reviewStatus,
    }),
  };
}

function createMemoryRepository(options: {
  applications?: StoredApplication[];
  users?: AssignmentUser[];
  assignments?: FixtureAssignment[];
  overdueAlerts?: OverdueAssignmentAlert[];
  alertDismissals?: AssignmentAlertDismissalData[];
  revisionChangeOnApplicationLock?: {
    applicationId: string;
    assignmentEpisodeId: string;
    dueDate: string;
    dueDateRevision: number;
  };
  failAlertDismissal?: boolean;
  conflicts?: string[];
  failAssignmentTimeline?: boolean;
  failDueDateTimeline?: boolean;
  failRemovalTimeline?: boolean;
  returnNullOnRemoval?: boolean;
  reviews?: Array<{
    applicationId: string;
    reviewerId: string;
    status: ReviewStatus;
  }>;
  failTimelineForApplication?: string;
} = {}) {
  type State = {
    applications: StoredApplication[];
    users: AssignmentUser[];
    assignments: FixtureAssignment[];
    alertDismissals: AssignmentAlertDismissalData[];
    reviews: Array<{
      applicationId: string;
      reviewerId: string;
      status: ReviewStatus;
    }>;
    conflicts: string[];
    statusEvents: ApplicationTimelineEvent[];
    assignmentEvents: AssignmentTimelineEvent[];
    dueDateEvents: AssignmentDueDateTimelineEvent[];
    removalEvents: AssignmentRemovalTimelineEvent[];
  };
  let state: State = {
    applications: options.applications ?? [createApplication()],
    users: options.users ?? [
      createUser(programOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(otherProgramOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(reviewerId, UserRole.REVIEWER),
      createUser(disabledReviewerId, UserRole.REVIEWER, "2026-12-01T00:00:00Z"),
    ],
    assignments: options.assignments ?? [],
    alertDismissals: options.alertDismissals ?? [],
    reviews: options.reviews ?? [],
    conflicts: options.conflicts ?? [],
    statusEvents: [],
    assignmentEvents: [],
    dueDateEvents: [],
    removalEvents: [],
  };
  const lockOrder: string[] = [];
  const reviewerLocks = new Map<string, Promise<void>>();
  let simulatedAssignmentAfterApplicationLock: FixtureAssignment | null = null;
  let nextAssignmentId = 1;
  let transactionCount = 0;
  let failAssignmentTimeline = options.failAssignmentTimeline ?? false;
  let failDueDateTimeline = options.failDueDateTimeline ?? false;
  let failRemovalTimeline = options.failRemovalTimeline ?? false;
  let revisionChangeOnApplicationLock =
    options.revisionChangeOnApplicationLock;
  let overdueAlertRequest: {
    programOfficerId: string;
    currentUtcDate: string;
  } | null = null;
  const returnNullOnRemoval = options.returnNullOnRemoval ?? false;

  function clone<T>(value: T): T {
    return structuredClone(value);
  }

  async function acquireReviewerLock(reviewer: string): Promise<() => void> {
    const previous = reviewerLocks.get(reviewer) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    reviewerLocks.set(reviewer, current);
    await previous;
    return () => {
      release();
      if (reviewerLocks.get(reviewer) === current) {
        reviewerLocks.delete(reviewer);
      }
    };
  }

  const repository: BulkAssignmentRepository = {
    async listActiveReviewerOptions() {
      return state.users
        .filter(
          (user) => user.role === UserRole.REVIEWER && user.disabledAt === null,
        )
        .map((user) => ({
          id: user.id,
          displayName: user.displayName,
          activeAssignmentCount: state.assignments.filter(
            (assignment) =>
              assignment.reviewerId === user.id &&
              assignment.removedAt === null &&
              assignment.completedAt === null,
          ).length,
        }))
        .sort(
          (a, b) =>
            (a.displayName < b.displayName ? -1 : a.displayName > b.displayName ? 1 : 0) ||
            (a.id < b.id ? -1 : 1),
        );
    },
    async listEligibleRoundApplicationIds(ownerId, roundId, limit) {
      // Deliberately unsorted (descending) so tests prove the service orders it.
      return state.applications
        .filter(
          (candidate) =>
            candidate.ownerId === ownerId &&
            candidate.record.fundingRoundId === roundId &&
            candidate.record.archivedAt === null &&
            (candidate.record.status === ApplicationStatus.SUBMITTED ||
              candidate.record.status === ApplicationStatus.ASSIGNED ||
              candidate.record.status === ApplicationStatus.UNDER_REVIEW),
        )
        .map((candidate) => candidate.record.id)
        .sort()
        .reverse()
        .slice(0, limit);
    },
    async findUser(id) {
      const user = state.users.find((candidate) => candidate.id === id);
      return user ? clone(user) : null;
    },
    async listOwnedApplicationAssignments(applicationId, ownerId) {
      const app = state.applications.find(
        (candidate) =>
          candidate.record.id === applicationId &&
          candidate.ownerId === ownerId,
      );
      if (!app) {
        return null;
      }
      return clone(
        state.assignments.filter(
          (assignment) => assignment.applicationId === applicationId,
        ),
      );
    },
    async listOverdueAssignmentAlerts(ownerId, currentUtcDate) {
      overdueAlertRequest = { programOfficerId: ownerId, currentUtcDate };
      return clone(options.overdueAlerts ?? []);
    },
    async transaction<T>(
      work: (transaction: AssignmentTransaction) => Promise<T>,
    ): Promise<T> {
      const working = clone(state);
      transactionCount += 1;
      const releases: Array<() => void> = [];
      try {
        const transaction: AssignmentTransaction = {
          async lockApplication(id) {
            lockOrder.push(`application:${id}`);
            const revisionChange = revisionChangeOnApplicationLock;
            if (revisionChange?.applicationId === id) {
              const assignment = working.assignments.find(
                (candidate) =>
                  candidate.id === revisionChange.assignmentEpisodeId,
              );
              assert.ok(assignment);
              assignment.dueDate = revisionChange.dueDate;
              assignment.dueDateRevision = revisionChange.dueDateRevision;
              simulatedAssignmentAfterApplicationLock = clone(assignment);
              revisionChangeOnApplicationLock = undefined;
            }
          },
          async lockReviewer(id) {
            lockOrder.push(`reviewer:${id}`);
            releases.push(await acquireReviewerLock(id));
            working.assignments = clone(state.assignments);
            if (simulatedAssignmentAfterApplicationLock) {
              working.assignments = working.assignments.map((assignment) =>
                assignment.id ===
                simulatedAssignmentAfterApplicationLock?.id
                  ? clone(simulatedAssignmentAfterApplicationLock)
                  : assignment,
              );
            }
            working.conflicts = clone(state.conflicts);
          },
          async findUser(id) {
            const user = working.users.find((candidate) => candidate.id === id);
            return user ? clone(user) : null;
          },
          async findOwnedAssignmentForDismissal(
            assignmentEpisodeId,
            ownerId,
          ) {
            const assignment = working.assignments.find(
              (candidate) => candidate.id === assignmentEpisodeId,
            );
            if (!assignment) {
              return null;
            }
            const app = working.applications.find(
              (candidate) =>
                candidate.record.id === assignment.applicationId &&
                candidate.ownerId === ownerId,
            );
            return app
              ? {
                  ...clone(assignment),
                  applicationArchivedAt: app.record.archivedAt,
                }
              : null;
          },
          async findOwnedAssignment(appId, assignmentEpisodeId, ownerId) {
            const app = working.applications.find(
              (candidate) =>
                candidate.record.id === appId &&
                candidate.ownerId === ownerId,
            );
            if (!app) {
              return null;
            }
            const assignment = working.assignments.find(
              (candidate) =>
                candidate.id === assignmentEpisodeId &&
                candidate.applicationId === appId,
            );
            return assignment
              ? {
                  ...clone(assignment),
                  applicationArchivedAt: app.record.archivedAt,
                }
              : null;
          },
          async findOwnedApplication(id, ownerId) {
            const app = working.applications.find(
              (candidate) =>
                candidate.record.id === id && candidate.ownerId === ownerId,
            );
            return app ? clone(app.record) : null;
          },
          async countCompletedReviews() {
            return 0;
          },
          async updateOwnedApplicationStatus(
            id,
            ownerId,
            expectedStatus,
            data: ApplicationStatusUpdate,
          ) {
            const app = working.applications.find(
              (candidate) =>
                candidate.record.id === id &&
                candidate.ownerId === ownerId &&
                candidate.record.status === expectedStatus &&
                candidate.record.archivedAt === null,
            );
            if (!app) {
              return null;
            }
            app.record = {
              ...app.record,
              status: data.status,
              decisionOutcome: data.decisionOutcome,
              decidedAt: data.decidedAt,
              decisionRationale: data.decisionRationale,
              updatedAt: now().toISOString(),
            };
            return clone(app.record);
          },
          async createTimelineEvent(event) {
            working.statusEvents.push(clone(event));
          },
          async hasConflictDeclaration(appId, id) {
            return working.conflicts.includes(`${appId}:${id}`);
          },
          async hasCompletedReview(appId, id) {
            return working.reviews.some(
              (review) =>
                review.applicationId === appId &&
                review.reviewerId === id &&
                review.status === ReviewStatus.COMPLETED,
            );
          },
          async hasActiveAssignment(appId, id) {
            return working.assignments.some(
              (assignment) =>
                assignment.applicationId === appId &&
                assignment.reviewerId === id &&
                assignment.removedAt === null &&
                assignment.completedAt === null,
            );
          },
          async countActiveAssignments(id) {
            return working.assignments.filter(
              (assignment) =>
                assignment.reviewerId === id &&
                assignment.removedAt === null &&
                assignment.completedAt === null,
            ).length;
          },
          async createAssignment(data) {
            const user = working.users.find(
              (candidate) => candidate.id === data.reviewerId,
            );
            assert.ok(user);
            const assignment: FixtureAssignment = {
              id: `created-assignment-${nextAssignmentId++}`,
              applicationId: data.applicationId,
              reviewerId: data.reviewerId,
              reviewerName: user.displayName,
              assignedById: data.assignedById,
              dueDate: data.dueDate,
              dueDateRevision: 1,
              assignedAt: now().toISOString(),
              removedAt: null,
              completedAt: null,
            };
            working.assignments.push(assignment);
            return clone(assignment);
          },
          async updateAssignmentDueDate(data) {
            const assignment = working.assignments.find(
              (candidate) =>
                candidate.id === data.assignmentEpisodeId &&
                candidate.applicationId === data.applicationId &&
                candidate.dueDateRevision === data.expectedRevision &&
                candidate.removedAt === null &&
                candidate.completedAt === null,
            );
            if (!assignment) {
              return null;
            }
            assignment.dueDate = data.dueDate;
            assignment.dueDateRevision += 1;
            return clone(assignment);
          },
          async removeActiveAssignment(data) {
            if (returnNullOnRemoval) {
              return null;
            }
            const assignment = working.assignments.find(
              (candidate) =>
                candidate.id === data.assignmentEpisodeId &&
                candidate.applicationId === data.applicationId &&
                candidate.removedAt === null &&
                candidate.completedAt === null,
            );
            if (!assignment) {
              return null;
            }
            assignment.removedAt = data.removedAt;
            return clone(assignment);
          },
          async createAssignmentTimelineEvent(event) {
            if (
              failAssignmentTimeline ||
              event.applicationId === options.failTimelineForApplication
            ) {
              throw new Error("Timeline unavailable.");
            }
            working.assignmentEvents.push(clone(event));
          },
          async createAssignmentDueDateTimelineEvent(event) {
            if (failDueDateTimeline) {
              throw new Error("Due-date timeline unavailable.");
            }
            working.dueDateEvents.push(clone(event));
          },
          async createAssignmentRemovalTimelineEvent(event) {
            if (failRemovalTimeline) {
              throw new Error("Removal timeline unavailable.");
            }
            working.removalEvents.push(clone(event));
          },
          async createAlertDismissal(data) {
            if (options.failAlertDismissal) {
              throw new Error("Alert dismissal unavailable.");
            }
            const alreadyDismissed = working.alertDismissals.some(
              (dismissal) =>
                dismissal.assignmentEpisodeId === data.assignmentEpisodeId &&
                dismissal.programOfficerId === data.programOfficerId &&
                dismissal.dismissedRevision === data.dismissedRevision,
            );
            if (!alreadyDismissed) {
              working.alertDismissals.push(clone(data));
            }
          },
        };

        const result = await work(transaction);
        state = working;
        return result;
      } finally {
        for (const release of releases.reverse()) {
          release();
        }
      }
    },
  };

  return {
    repository,
    get state() {
      return clone(state);
    },
    get lockOrder() {
      return [...lockOrder];
    },
    get transactionCount() {
      return transactionCount;
    },
    get overdueAlertRequest() {
      return clone(overdueAlertRequest);
    },
    setFailAssignmentTimeline(value: boolean) {
      failAssignmentTimeline = value;
    },
    setFailDueDateTimeline(value: boolean) {
      failDueDateTimeline = value;
    },
    setFailRemovalTimeline(value: boolean) {
      failRemovalTimeline = value;
    },
  };
}

function service(repository: AssignmentRepository) {
  return createAssignmentService(repository, now);
}

function createInput(reviewer = reviewerId) {
  return { reviewerId: reviewer, dueDate };
}

test("creates an assignment, transitions SUBMITTED, and records both timeline events", async () => {
  const memory = createMemoryRepository({
    applications: [
      createApplication({ status: ApplicationStatus.SUBMITTED }),
    ],
  });
  const created = await service(memory.repository).createAssignment(
    programOfficerId,
    applicationId,
    createInput(),
  );
  const state = memory.state;

  assert.equal(created.applicationId, applicationId);
  assert.equal(created.reviewerId, reviewerId);
  assert.equal(created.assignedById, programOfficerId);
  assert.equal(created.dueDate, dueDate);
  assert.equal(
    state.applications[0].record.status,
    ApplicationStatus.ASSIGNED,
  );
  assert.deepEqual(
    state.statusEvents.map((event) => event.payload),
    [{ from: ApplicationStatus.SUBMITTED, to: ApplicationStatus.ASSIGNED }],
  );
  assert.equal(state.assignmentEvents.length, 1);
  assert.deepEqual(state.assignmentEvents[0], {
    applicationId,
    actorId: programOfficerId,
    assignmentEpisodeId: created.id,
    eventType: TimelineEventType.REVIEWER_ASSIGNED,
    payload: { reviewerId, dueDate },
  });
  assert.deepEqual(memory.lockOrder, [
    `application:${applicationId}`,
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
  ]);
});

test("allows assignments to already ASSIGNED and UNDER_REVIEW applications", async () => {
  for (const status of [
    ApplicationStatus.ASSIGNED,
    ApplicationStatus.UNDER_REVIEW,
  ]) {
    const memory = createMemoryRepository({
      applications: [createApplication({ status })],
    });
    const created = await service(memory.repository).createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    );
    assert.equal(created.applicationId, applicationId);
    assert.equal(memory.state.applications[0].record.status, status);
    assert.equal(memory.state.statusEvents.length, 0);
    assert.deepEqual(memory.lockOrder, [
      `application:${applicationId}`,
      `reviewer:${reviewerId}`,
    ]);
  }
});

test("rejects applications that are not owned by the active Program Officer", async () => {
  const memory = createMemoryRepository();

  await assert.rejects(
    service(memory.repository).createAssignment(
      otherProgramOfficerId,
      applicationId,
      createInput(),
    ),
    ApplicationNotFoundError,
  );
  assert.equal(memory.state.assignments.length, 0);
});

test("rejects inactive Program Officers, archived applications, and terminal statuses", async () => {
  const disabledOfficer = createUser(
    programOfficerId,
    UserRole.PROGRAM_OFFICER,
    "2026-12-01T00:00:00Z",
  );
  const disabledMemory = createMemoryRepository({
    users: [disabledOfficer, createUser(reviewerId, UserRole.REVIEWER)],
  });
  await assert.rejects(
    service(disabledMemory.repository).createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    ),
    ProgramOfficerRequiredError,
  );

  const archivedMemory = createMemoryRepository({
    applications: [
      createApplication({
        status: ApplicationStatus.ASSIGNED,
        archivedAt: "2026-12-01T00:00:00Z",
      }),
    ],
  });
  await assert.rejects(
    service(archivedMemory.repository).createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    ),
    ArchivedApplicationAssignmentError,
  );

  const decidedMemory = createMemoryRepository({
    applications: [createApplication({ status: ApplicationStatus.DECIDED })],
  });
  await assert.rejects(
    service(decidedMemory.repository).createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    ),
    ApplicationNotAssignableError,
  );
});

test("rejects disabled and wrong-role reviewer accounts", async () => {
  for (const reviewer of [
    createUser(
      disabledReviewerId,
      UserRole.REVIEWER,
      "2026-12-01T00:00:00Z",
    ),
    createUser(disabledReviewerId, UserRole.PROGRAM_OFFICER),
  ]) {
    const memory = createMemoryRepository({
      users: [
        createUser(programOfficerId, UserRole.PROGRAM_OFFICER),
        reviewer,
      ],
    });
    await assert.rejects(
      service(memory.repository).createAssignment(
        programOfficerId,
        applicationId,
        createInput(disabledReviewerId),
      ),
      ReviewerNotEligibleError,
    );
    assert.equal(memory.state.assignments.length, 0);
  }
});

test("rejects conflicts and duplicate active assignments", async () => {
  const conflicted = createMemoryRepository({
    conflicts: [`${applicationId}:${reviewerId}`],
  });
  await assert.rejects(
    service(conflicted.repository).createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    ),
    ConflictPreventsAssignmentError,
  );

  const duplicate = createMemoryRepository({
    assignments: [
      createAssignment({ applicationId, reviewerId }),
    ],
  });
  await assert.rejects(
    service(duplicate.repository).createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    ),
    DuplicateActiveAssignmentError,
  );
});

test("enforces five active slots and counts draft assignments", async () => {
  const assignments = Array.from({ length: 5 }, (_, index) =>
    createAssignment({
      id: `active-${index}`,
      reviewStatus: index === 4 ? ReviewStatus.DRAFT : undefined,
    }),
  );
  const memory = createMemoryRepository({ assignments });

  await assert.rejects(
    service(memory.repository).createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    ),
    ReviewerAssignmentCapacityError,
  );
  assert.equal(memory.state.assignments.length, 5);
});

test("excludes completed and removed assignments from the active capacity", async () => {
  const assignments = [
    ...Array.from({ length: 4 }, (_, index) =>
      createAssignment({ id: `active-${index}` }),
    ),
    createAssignment({
      id: "completed",
      completedAt: "2026-12-06T00:00:00Z",
    }),
    createAssignment({
      id: "removed",
      removedAt: "2026-12-06T00:00:00Z",
    }),
  ];
  const memory = createMemoryRepository({ assignments });

  await service(memory.repository).createAssignment(
    programOfficerId,
    applicationId,
    createInput(),
  );
  assert.equal(
    memory.state.assignments.filter(
      (assignment) =>
        assignment.removedAt === null && assignment.completedAt === null,
    ).length,
    5,
  );
});

test("serializes concurrent assignments for the same reviewer at the capacity limit", async () => {
  const memory = createMemoryRepository({
    applications: [
      createApplication({
        id: applicationId,
        status: ApplicationStatus.UNDER_REVIEW,
      }),
      createApplication({
        id: otherApplicationId,
        status: ApplicationStatus.UNDER_REVIEW,
      }),
    ],
    assignments: Array.from({ length: 4 }, (_, index) =>
      createAssignment({
        id: `active-${index}`,
        applicationId: `00000000-0000-4000-8000-${String(
          100 + index,
        ).padStart(12, "0")}`,
      }),
    ),
  });
  const assignmentService = service(memory.repository);

  const results = await Promise.allSettled([
    assignmentService.createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    ),
    assignmentService.createAssignment(
      programOfficerId,
      otherApplicationId,
      createInput(),
    ),
  ]);

  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(
    results.filter(
      (result) =>
        result.status === "rejected" &&
        result.reason instanceof ReviewerAssignmentCapacityError,
    ).length,
    1,
  );
  assert.equal(
    memory.state.assignments.filter(
      (assignment) =>
        assignment.removedAt === null && assignment.completedAt === null,
    ).length,
    5,
  );
});

test("rolls back the status transition and assignment when timeline creation fails", async () => {
  const memory = createMemoryRepository({
    applications: [
      createApplication({ status: ApplicationStatus.SUBMITTED }),
    ],
    failAssignmentTimeline: true,
  });

  await assert.rejects(
    service(memory.repository).createAssignment(
      programOfficerId,
      applicationId,
      createInput(),
    ),
    /Timeline unavailable/,
  );
  assert.equal(
    memory.state.applications[0].record.status,
    ApplicationStatus.SUBMITTED,
  );
  assert.equal(memory.state.assignments.length, 0);
  assert.equal(memory.state.statusEvents.length, 0);
  assert.equal(memory.state.assignmentEvents.length, 0);
});

test("lists complete assignment history only for an active owning Program Officer", async () => {
  const memory = createMemoryRepository({
    assignments: [
      createAssignment({ id: "active", applicationId }),
      createAssignment({
        id: "completed",
        applicationId,
        completedAt: "2026-12-06T00:00:00Z",
      }),
      createAssignment({
        id: "removed",
        applicationId,
        removedAt: "2026-12-06T00:00:00Z",
      }),
    ],
  });
  const assignmentService = service(memory.repository);

  const owned = await assignmentService.listApplicationAssignments(
    programOfficerId,
    applicationId,
  );
  const notOwned = await assignmentService.listApplicationAssignments(
    otherProgramOfficerId,
    applicationId,
  );

  assert.equal(owned?.length, 3);
  assert.equal(notOwned, null);
  await assert.rejects(
    assignmentService.listApplicationAssignments(reviewerId, applicationId),
    ProgramOfficerRequiredError,
  );
});

test("lists overdue alerts for an active Program Officer using the UTC calendar date", async () => {
  const alert: OverdueAssignmentAlert = {
    assignmentEpisodeId: dueDateAssignmentId,
    applicationId,
    organizationName: "Evergreen Foundation",
    reviewerName: "Reviewer One",
    dueDate: "2026-12-06",
    dueDateRevision: 2,
  };
  const memory = createMemoryRepository({ overdueAlerts: [alert] });
  const serviceWithUtcBoundary = createAssignmentService(
    memory.repository,
    () => new Date("2026-12-08T00:30:00+05:30"),
  );

  assert.deepEqual(
    await serviceWithUtcBoundary.listOverdueAssignmentAlerts(programOfficerId),
    [alert],
  );
  assert.deepEqual(memory.overdueAlertRequest, {
    programOfficerId,
    currentUtcDate: "2026-12-07",
  });
});

test("overdue alerts require an active Program Officer", async () => {
  const memory = createMemoryRepository({
    users: [
      createUser(programOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(otherProgramOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(reviewerId, UserRole.REVIEWER),
      createUser(
        "00000000-0000-4000-8000-000000000022",
        UserRole.PROGRAM_OFFICER,
        "2026-12-01T00:00:00Z",
      ),
    ],
  });
  const assignmentService = service(memory.repository);

  await assert.rejects(
    assignmentService.listOverdueAssignmentAlerts("not-a-uuid"),
  );
  await assert.rejects(
    assignmentService.listOverdueAssignmentAlerts(reviewerId),
    ProgramOfficerRequiredError,
  );
  await assert.rejects(
    assignmentService.listOverdueAssignmentAlerts(
      "00000000-0000-4000-8000-000000000022",
    ),
    ProgramOfficerRequiredError,
  );
  assert.equal(memory.overdueAlertRequest, null);
});

test("dismisses an overdue alert once for the owning Program Officer", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
    dueDate: "2026-12-06",
  });
  const memory = createMemoryRepository({ assignments: [assignment] });
  const assignmentService = service(memory.repository);
  const dismissal = {
    assignmentEpisodeId: dueDateAssignmentId,
    programOfficerId,
    dismissedRevision: 1,
  };

  await assignmentService.dismissOverdueAssignmentAlert(
    programOfficerId,
    dueDateAssignmentId,
  );
  await assignmentService.dismissOverdueAssignmentAlert(
    programOfficerId,
    dueDateAssignmentId,
  );

  assert.deepEqual(memory.state.alertDismissals, [dismissal]);
  assert.deepEqual(memory.lockOrder, [
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
  ]);
});

test("rejects dismissal of an overdue archived assignment without writing a dismissal", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
    dueDate: "2026-12-06",
  });
  const memory = createMemoryRepository({
    applications: [
      createApplication({
        id: applicationId,
        archivedAt: "2026-12-06T00:00:00.000Z",
      }),
    ],
    assignments: [assignment],
  });

  await assert.rejects(
    service(memory.repository).dismissOverdueAssignmentAlert(
      programOfficerId,
      dueDateAssignmentId,
    ),
    AssignmentNotDismissibleError,
  );

  assert.deepEqual(memory.state.alertDismissals, []);
});

test("alert dismissal validates IDs and requires an active Program Officer", async () => {
  const disabledProgramOfficerId = "00000000-0000-4000-8000-000000000022";
  const memory = createMemoryRepository({
    users: [
      createUser(programOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(otherProgramOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(reviewerId, UserRole.REVIEWER),
      createUser(
        disabledProgramOfficerId,
        UserRole.PROGRAM_OFFICER,
        "2026-12-01T00:00:00Z",
      ),
    ],
  });
  const assignmentService = service(memory.repository);

  assert.throws(() =>
    assignmentService.dismissOverdueAssignmentAlert(
      "not-a-uuid",
      dueDateAssignmentId,
    ),
  );
  assert.throws(() =>
    assignmentService.dismissOverdueAssignmentAlert(
      programOfficerId,
      "not-a-uuid",
    ),
  );
  await assert.rejects(
    assignmentService.dismissOverdueAssignmentAlert(
      reviewerId,
      dueDateAssignmentId,
    ),
    ProgramOfficerRequiredError,
  );
  await assert.rejects(
    assignmentService.dismissOverdueAssignmentAlert(
      disabledProgramOfficerId,
      dueDateAssignmentId,
    ),
    ProgramOfficerRequiredError,
  );
  assert.deepEqual(memory.state.alertDismissals, []);
});

test("alert dismissal hides missing and other-officer assignments", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
    dueDate: "2026-12-06",
  });
  const memory = createMemoryRepository({ assignments: [assignment] });
  const assignmentService = service(memory.repository);

  await assert.rejects(
    assignmentService.dismissOverdueAssignmentAlert(
      programOfficerId,
      "00000000-0000-4000-8000-000000000099",
    ),
    AssignmentNotFoundError,
  );
  await assert.rejects(
    assignmentService.dismissOverdueAssignmentAlert(
      otherProgramOfficerId,
      dueDateAssignmentId,
    ),
    AssignmentNotFoundError,
  );
  assert.deepEqual(memory.state.alertDismissals, []);
});

test("alert dismissal rejects inactive and not-yet-overdue assignments", async () => {
  const cases: Array<{
    application?: StoredApplication;
    assignment: FixtureAssignment;
    error: new (...args: never[]) => Error;
  }> = [
    {
      assignment: createAssignment({
        id: "00000000-0000-4000-8000-000000000034",
        applicationId,
        dueDate: "2026-12-06",
        removedAt: "2026-12-06T00:00:00.000Z",
      }),
      error: AssignmentNotDismissibleError,
    },
    {
      assignment: createAssignment({
        id: "00000000-0000-4000-8000-000000000035",
        applicationId,
        dueDate: "2026-12-06",
        completedAt: "2026-12-06T00:00:00.000Z",
      }),
      error: AssignmentNotDismissibleError,
    },
    {
      assignment: createAssignment({
        id: "00000000-0000-4000-8000-000000000036",
        applicationId,
        dueDate: "2026-12-07",
      }),
      error: AssignmentNotOverdueError,
    },
    {
      assignment: createAssignment({
        id: "00000000-0000-4000-8000-000000000037",
        applicationId,
        dueDate: "2026-12-08",
      }),
      error: AssignmentNotOverdueError,
    },
  ];

  for (const testCase of cases) {
    const memory = createMemoryRepository({
      applications: testCase.application ? [testCase.application] : undefined,
      assignments: [testCase.assignment],
    });

    await assert.rejects(
      service(memory.repository).dismissOverdueAssignmentAlert(
        programOfficerId,
        testCase.assignment.id,
      ),
      testCase.error,
    );
    assert.deepEqual(memory.state.alertDismissals, []);
  }
});

test("alert dismissal applies the UTC calendar date at the overdue boundary", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
    dueDate: "2026-12-07",
  });
  const memory = createMemoryRepository({ assignments: [assignment] });
  const serviceWithUtcBoundary = createAssignmentService(
    memory.repository,
    () => new Date("2026-12-08T00:30:00+05:30"),
  );

  await assert.rejects(
    serviceWithUtcBoundary.dismissOverdueAssignmentAlert(
      programOfficerId,
      dueDateAssignmentId,
    ),
    AssignmentNotOverdueError,
  );
  assert.deepEqual(memory.state.alertDismissals, []);
});

test("alert dismissal records the revision re-read after locking the application", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
    dueDate: "2026-12-05",
    dueDateRevision: 1,
  });
  const memory = createMemoryRepository({
    assignments: [assignment],
    alertDismissals: [
      {
        assignmentEpisodeId: dueDateAssignmentId,
        programOfficerId,
        dismissedRevision: 1,
      },
    ],
    revisionChangeOnApplicationLock: {
      applicationId,
      assignmentEpisodeId: dueDateAssignmentId,
      dueDate: "2026-12-06",
      dueDateRevision: 2,
    },
  });

  await service(memory.repository).dismissOverdueAssignmentAlert(
    programOfficerId,
    dueDateAssignmentId,
  );

  assert.deepEqual(memory.state.alertDismissals, [
    {
      assignmentEpisodeId: dueDateAssignmentId,
      programOfficerId,
      dismissedRevision: 1,
    },
    {
      assignmentEpisodeId: dueDateAssignmentId,
      programOfficerId,
      dismissedRevision: 2,
    },
  ]);
});

test("alert dismissal rolls back when the dismissal write fails", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
    dueDate: "2026-12-06",
  });
  const memory = createMemoryRepository({
    assignments: [assignment],
    failAlertDismissal: true,
  });

  await assert.rejects(
    service(memory.repository).dismissOverdueAssignmentAlert(
      programOfficerId,
      dueDateAssignmentId,
    ),
    /Alert dismissal unavailable/,
  );
  assert.deepEqual(memory.state.alertDismissals, []);
});

const reviewerOptionIds = [
  "00000000-0000-4000-8000-0000000000a1",
  "00000000-0000-4000-8000-0000000000a2",
  "00000000-0000-4000-8000-0000000000a3",
  "00000000-0000-4000-8000-0000000000a4",
];

test("lists active reviewer options with only id, name and active assignment count", async () => {
  const [first, second, third, disabled] = reviewerOptionIds;
  const named = (id: string, displayName: string, disabledAt: string | null = null) => ({
    ...createUser(id, UserRole.REVIEWER, disabledAt),
    displayName,
  });
  const memory = createMemoryRepository({
    users: [
      createUser(programOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(otherProgramOfficerId, UserRole.PROGRAM_OFFICER),
      named(third, "Zed"),
      named(second, "Alex"),
      named(first, "Alex"),
      named(disabled, "Disabled", "2026-12-01T00:00:00Z"),
    ],
    assignments: [
      createAssignment({ id: "a1", reviewerId: first, applicationId }),
      createAssignment({ id: "a2", reviewerId: first, applicationId: otherApplicationId }),
      createAssignment({ id: "a3", reviewerId: first, removedAt: "2026-12-02T00:00:00Z" }),
      createAssignment({ id: "a4", reviewerId: first, completedAt: "2026-12-02T00:00:00Z" }),
      createAssignment({ id: "a5", reviewerId: disabled }),
    ],
  });

  const options = await service(memory.repository).listReviewerOptions(
    programOfficerId,
  );

  assert.deepEqual(options, [
    { id: first, displayName: "Alex", activeAssignmentCount: 2 },
    { id: second, displayName: "Alex", activeAssignmentCount: 0 },
    { id: third, displayName: "Zed", activeAssignmentCount: 0 },
  ]);
  for (const option of options) {
    assert.deepEqual(Object.keys(option).sort(), [
      "activeAssignmentCount",
      "displayName",
      "id",
    ]);
  }
});

test("reviewer options are an empty list when no active reviewers exist", async () => {
  const memory = createMemoryRepository({
    users: [
      createUser(programOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(disabledReviewerId, UserRole.REVIEWER, "2026-12-01T00:00:00Z"),
    ],
  });
  assert.deepEqual(
    await service(memory.repository).listReviewerOptions(programOfficerId),
    [],
  );
});

test("reviewer options reject inactive, wrong-role, unknown and malformed Program Officers", async () => {
  const memory = createMemoryRepository({
    users: [
      createUser(programOfficerId, UserRole.PROGRAM_OFFICER, "2026-12-01T00:00:00Z"),
      createUser(otherProgramOfficerId, UserRole.PROGRAM_OFFICER),
      createUser(reviewerId, UserRole.REVIEWER),
    ],
  });
  const assignmentService = service(memory.repository);

  for (const actor of [
    programOfficerId,
    reviewerId,
    "00000000-0000-4000-8000-0000000000ff",
  ]) {
    await assert.rejects(
      assignmentService.listReviewerOptions(actor),
      ProgramOfficerRequiredError,
    );
  }
  await assert.rejects(assignmentService.listReviewerOptions("not-a-uuid"));
  assert.equal(
    (await assignmentService.listReviewerOptions(otherProgramOfficerId)).length,
    1,
  );
});

test("updates due dates with revisions, append-only events, and application-first locks", async () => {
  const memory = createMemoryRepository({
    assignments: [createAssignment({ id: dueDateAssignmentId, applicationId })],
  });
  const assignmentService = service(memory.repository);

  const first = await assignmentService.updateAssignmentDueDate(
    programOfficerId,
    applicationId,
    dueDateAssignmentId,
    { dueDate: "2026-12-09" },
  );
  const second = await assignmentService.updateAssignmentDueDate(
    programOfficerId,
    applicationId,
    dueDateAssignmentId,
    { dueDate: "2026-12-10" },
  );

  assert.equal(first.dueDate, "2026-12-09");
  assert.equal(first.dueDateRevision, 2);
  assert.equal(second.dueDate, "2026-12-10");
  assert.equal(second.dueDateRevision, 3);
  assert.deepEqual(memory.state.dueDateEvents, [
    {
      applicationId,
      actorId: programOfficerId,
      assignmentEpisodeId: dueDateAssignmentId,
      eventType: TimelineEventType.DUE_DATE_CHANGED,
      payload: {
        previousDueDate: dueDate,
        newDueDate: "2026-12-09",
        dueDateRevision: 2,
      },
    },
    {
      applicationId,
      actorId: programOfficerId,
      assignmentEpisodeId: dueDateAssignmentId,
      eventType: TimelineEventType.DUE_DATE_CHANGED,
      payload: {
        previousDueDate: "2026-12-09",
        newDueDate: "2026-12-10",
        dueDateRevision: 3,
      },
    },
  ]);
  assert.notEqual(second.dueDateRevision, 1);
  assert.deepEqual(memory.lockOrder, [
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
  ]);
});

test("allows an active assignment due date to change to a past date", async () => {
  const previousDueDate = "2026-12-12";
  const pastDueDate = "2026-12-08";
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
    dueDate: previousDueDate,
    dueDateRevision: 2,
  });
  const memory = createMemoryRepository({ assignments: [assignment] });
  const assignmentService = createAssignmentService(
    memory.repository,
    () => new Date("2026-12-10T12:00:00.000Z"),
  );

  const updated = await assignmentService.updateAssignmentDueDate(
    programOfficerId,
    applicationId,
    assignment.id,
    { dueDate: pastDueDate },
  );

  assert.equal(updated.dueDate, pastDueDate);
  assert.equal(updated.dueDateRevision, 3);
  assert.deepEqual(memory.state.dueDateEvents, [
    {
      applicationId,
      actorId: programOfficerId,
      assignmentEpisodeId: assignment.id,
      eventType: TimelineEventType.DUE_DATE_CHANGED,
      payload: {
        previousDueDate,
        newDueDate: pastDueDate,
        dueDateRevision: 3,
      },
    },
  ]);
  assert.deepEqual(memory.lockOrder, [
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
  ]);
});

test("requires an active owning Program Officer for due-date changes", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({ assignments: [assignment] });
  const assignmentService = service(memory.repository);

  await assert.rejects(
    assignmentService.updateAssignmentDueDate(
      otherProgramOfficerId,
      applicationId,
      assignment.id,
      { dueDate: "2026-12-09" },
    ),
    AssignmentNotFoundError,
  );
  await assert.rejects(
    assignmentService.updateAssignmentDueDate(
      reviewerId,
      applicationId,
      assignment.id,
      { dueDate: "2026-12-09" },
    ),
    ProgramOfficerRequiredError,
  );

  const disabledOfficer = createMemoryRepository({
    users: [
      createUser(
        programOfficerId,
        UserRole.PROGRAM_OFFICER,
        "2026-12-01T00:00:00Z",
      ),
      createUser(reviewerId, UserRole.REVIEWER),
    ],
    assignments: [assignment],
  });
  await assert.rejects(
    service(disabledOfficer.repository).updateAssignmentDueDate(
      programOfficerId,
      applicationId,
      assignment.id,
      { dueDate: "2026-12-09" },
    ),
    ProgramOfficerRequiredError,
  );
  assert.equal(memory.state.dueDateEvents.length, 0);
});

test("does not change completed or removed assignment due dates", async () => {
  for (const lifecycle of [
    { completedAt: "2026-12-06T00:00:00Z" },
    { removedAt: "2026-12-06T00:00:00Z" },
  ]) {
    const assignment = createAssignment({
      id: dueDateAssignmentId,
      applicationId,
      ...lifecycle,
    });
    const memory = createMemoryRepository({ assignments: [assignment] });

    await assert.rejects(
      service(memory.repository).updateAssignmentDueDate(
        programOfficerId,
        applicationId,
        assignment.id,
        { dueDate: "2026-12-09" },
      ),
      AssignmentNotActiveError,
    );
    assert.deepEqual(memory.state.assignments[0], assignment);
    assert.equal(memory.state.dueDateEvents.length, 0);
  }
});

test("rejects due-date changes for archived applications without changing history", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({
    applications: [
      createApplication({
        status: ApplicationStatus.UNDER_REVIEW,
        archivedAt: "2026-12-06T00:00:00Z",
      }),
    ],
    assignments: [assignment],
  });

  await assert.rejects(
    service(memory.repository).updateAssignmentDueDate(
      programOfficerId,
      applicationId,
      assignment.id,
      { dueDate: "2026-12-09" },
    ),
    ArchivedApplicationAssignmentError,
  );
  assert.deepEqual(memory.state.assignments[0], assignment);
  assert.equal(memory.state.assignments[0].dueDate, dueDate);
  assert.equal(memory.state.assignments[0].dueDateRevision, 1);
  assert.deepEqual(memory.state.dueDateEvents, []);
  assert.deepEqual(memory.lockOrder, [
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
  ]);
});

test("rolls back due-date and revision changes when its timeline event fails", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({
    assignments: [assignment],
    failDueDateTimeline: true,
  });

  await assert.rejects(
    service(memory.repository).updateAssignmentDueDate(
      programOfficerId,
      applicationId,
      assignment.id,
      { dueDate: "2026-12-09" },
    ),
    /Due-date timeline unavailable/,
  );
  assert.deepEqual(memory.state.assignments[0], assignment);
  assert.equal(memory.state.dueDateEvents.length, 0);
});

test("does not create a revision for an unchanged due date", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({ assignments: [assignment] });

  const result = await service(memory.repository).updateAssignmentDueDate(
    programOfficerId,
    applicationId,
    assignment.id,
    { dueDate },
  );

  assert.deepEqual(result, assignment);
  assert.equal(memory.state.dueDateEvents.length, 0);
});

test("removes an active assignment without deleting its history and appends an event", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({ assignments: [assignment] });

  const removed = await service(memory.repository).removeAssignment(
    programOfficerId,
    applicationId,
    assignment.id,
  );

  assert.equal(removed.id, assignment.id);
  assert.equal(removed.removedAt, now().toISOString());
  assert.equal(removed.completedAt, null);
  assert.equal(memory.state.assignments.length, 1);
  assert.equal(memory.state.assignments[0].removedAt, now().toISOString());
  assert.equal(
    memory.state.assignments.filter(
      (candidate) =>
        candidate.removedAt === null && candidate.completedAt === null,
    ).length,
    0,
  );
  assert.deepEqual(memory.state.removalEvents, [
    {
      applicationId,
      actorId: programOfficerId,
      assignmentEpisodeId: assignment.id,
      eventType: TimelineEventType.REVIEWER_REMOVED,
      payload: { reason: "program_officer" },
    },
  ]);
  assert.deepEqual(memory.lockOrder, [
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
  ]);
});

test("requires an active owning Program Officer to remove an assignment", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({ assignments: [assignment] });
  const assignmentService = service(memory.repository);

  await assert.rejects(
    assignmentService.removeAssignment(
      otherProgramOfficerId,
      applicationId,
      assignment.id,
    ),
    AssignmentNotFoundError,
  );
  await assert.rejects(
    assignmentService.removeAssignment(reviewerId, applicationId, assignment.id),
    ProgramOfficerRequiredError,
  );

  const disabledOfficer = createMemoryRepository({
    users: [
      createUser(
        programOfficerId,
        UserRole.PROGRAM_OFFICER,
        "2026-12-01T00:00:00Z",
      ),
      createUser(reviewerId, UserRole.REVIEWER),
    ],
    assignments: [assignment],
  });
  await assert.rejects(
    service(disabledOfficer.repository).removeAssignment(
      programOfficerId,
      applicationId,
      assignment.id,
    ),
    ProgramOfficerRequiredError,
  );
  assert.deepEqual(memory.state.assignments[0], assignment);
  assert.deepEqual(memory.state.removalEvents, []);
  assert.deepEqual(disabledOfficer.state.assignments[0], assignment);
  assert.deepEqual(disabledOfficer.state.removalEvents, []);
});

test("rejects removals for archived applications without changing assignment history", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({
    applications: [
      createApplication({
        status: ApplicationStatus.UNDER_REVIEW,
        archivedAt: "2026-12-06T00:00:00Z",
      }),
    ],
    assignments: [assignment],
  });

  await assert.rejects(
    service(memory.repository).removeAssignment(
      programOfficerId,
      applicationId,
      assignment.id,
    ),
    ArchivedApplicationAssignmentError,
  );
  assert.deepEqual(memory.state.assignments[0], assignment);
  assert.deepEqual(memory.state.removalEvents, []);
  assert.deepEqual(memory.lockOrder, [
    `application:${applicationId}`,
    `reviewer:${reviewerId}`,
  ]);
});

test("rejects missing, already removed, and completed assignments", async () => {
  const active = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const missing = createMemoryRepository({ assignments: [active] });
  await assert.rejects(
    service(missing.repository).removeAssignment(
      programOfficerId,
      applicationId,
      "00000000-0000-4000-8000-000000000099",
    ),
    AssignmentNotFoundError,
  );

  for (const assignment of [
    createAssignment({
      id: dueDateAssignmentId,
      applicationId,
      removedAt: "2026-12-06T00:00:00.000Z",
    }),
    createAssignment({
      id: dueDateAssignmentId,
      applicationId,
      completedAt: "2026-12-06T00:00:00.000Z",
    }),
  ]) {
    const memory = createMemoryRepository({ assignments: [assignment] });
    await assert.rejects(
      service(memory.repository).removeAssignment(
        programOfficerId,
        applicationId,
        assignment.id,
      ),
      AssignmentNotRemovableError,
    );
    assert.deepEqual(memory.state.assignments[0], assignment);
    assert.deepEqual(memory.state.removalEvents, []);
  }
});

test("rejects when the conditional removal update finds no active assignment", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({
    assignments: [assignment],
    returnNullOnRemoval: true,
  });

  await assert.rejects(
    service(memory.repository).removeAssignment(
      programOfficerId,
      applicationId,
      assignment.id,
    ),
    AssignmentRemovalConflictError,
  );
  assert.deepEqual(memory.state.assignments[0], assignment);
  assert.deepEqual(memory.state.removalEvents, []);
});

test("rolls back assignment removal when the timeline event fails", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({
    assignments: [assignment],
    failRemovalTimeline: true,
  });

  await assert.rejects(
    service(memory.repository).removeAssignment(
      programOfficerId,
      applicationId,
      assignment.id,
    ),
    /Removal timeline unavailable/,
  );
  assert.deepEqual(memory.state.assignments[0], assignment);
  assert.deepEqual(memory.state.removalEvents, []);
});

test("serializes concurrent removal attempts and preserves one audit event", async () => {
  const assignment = createAssignment({
    id: dueDateAssignmentId,
    applicationId,
  });
  const memory = createMemoryRepository({ assignments: [assignment] });
  const assignmentService = service(memory.repository);

  const results = await Promise.allSettled([
    assignmentService.removeAssignment(
      programOfficerId,
      applicationId,
      assignment.id,
    ),
    assignmentService.removeAssignment(
      programOfficerId,
      applicationId,
      assignment.id,
    ),
  ]);

  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.ok(rejected && rejected.reason instanceof AssignmentRemovalConflictError);
  assert.equal(memory.state.assignments.length, 1);
  assert.notEqual(memory.state.assignments[0].removedAt, null);
  assert.equal(memory.state.removalEvents.length, 1);

  await assert.rejects(
    assignmentService.removeAssignment(
      programOfficerId,
      applicationId,
      assignment.id,
    ),
    AssignmentNotRemovableError,
  );
  assert.equal(memory.state.removalEvents.length, 1);
});

test("rejects single assignment for a reviewer who already completed a review", async () => {
  for (const withHistory of [false, true]) {
    const memory = createMemoryRepository({
      applications: [createApplication({ status: ApplicationStatus.SUBMITTED })],
      reviews: [{ applicationId, reviewerId, status: ReviewStatus.COMPLETED }],
      assignments: withHistory
        ? [createAssignment({ applicationId, reviewerId, completedAt: "2026-12-06T00:00:00Z" })]
        : [],
    });
    await assert.rejects(
      service(memory.repository).createAssignment(
        programOfficerId,
        applicationId,
        createInput(),
      ),
      ReviewerAlreadyReviewedError,
    );
    const state = memory.state;
    assert.equal(state.applications[0].record.status, ApplicationStatus.SUBMITTED);
    assert.equal(state.assignmentEvents.length, 0);
    assert.equal(state.statusEvents.length, 0);
  }
});

test("allows reassignment after removal when the reviewer only has a DRAFT review", async () => {
  const memory = createMemoryRepository({
    reviews: [{ applicationId, reviewerId, status: ReviewStatus.DRAFT }],
    assignments: [
      createAssignment({
        id: "removed-episode",
        applicationId,
        reviewerId,
        removedAt: "2026-12-06T00:00:00Z",
      }),
    ],
  });
  const created = await service(memory.repository).createAssignment(
    programOfficerId,
    applicationId,
    createInput(),
  );
  const state = memory.state;

  assert.notEqual(created.id, "removed-episode");
  assert.equal(created.removedAt, null);
  assert.equal(state.assignments.length, 2);
  assert.equal(state.assignmentEvents.length, 1);
  // The draft row is left untouched for the review service to resume.
  assert.deepEqual(state.reviews, [
    { applicationId, reviewerId, status: ReviewStatus.DRAFT },
  ]);
});

const bulkRoundId = "00000000-0000-4000-8000-000000000040";
const bulkApp = (n: number) =>
  `00000000-0000-4000-8000-${String(100000 + n).padStart(12, "0")}`;
const bulkReviewer = (n: number) =>
  `00000000-0000-4000-8000-${String(200 + n).padStart(12, "0")}`;

function bulkUsers(reviewerCount: number, disabled: number[] = []) {
  return [
    createUser(programOfficerId, UserRole.PROGRAM_OFFICER),
    createUser(otherProgramOfficerId, UserRole.PROGRAM_OFFICER),
    ...Array.from({ length: reviewerCount }, (_, index) =>
      createUser(
        bulkReviewer(index + 1),
        UserRole.REVIEWER,
        disabled.includes(index + 1) ? "2026-12-01T00:00:00Z" : null,
      ),
    ),
  ];
}

function bulkApps(count: number, status: ApplicationStatus = ApplicationStatus.SUBMITTED) {
  return Array.from({ length: count }, (_, index) =>
    createApplication({ id: bulkApp(index + 1), status }),
  );
}

function bulkService(
  repository: BulkAssignmentRepository,
  reported: unknown[] = [],
) {
  return createBulkAssignmentService(repository, {
    now,
    reportUnexpectedError: (operation, error) => {
      reported.push({ operation, error });
    },
  });
}

function bulkInput(reviewerIds: string[]) {
  return { fundingRoundId: bulkRoundId, reviewerIds, dueDate };
}

test("bulk assigns every application and reviewer pair with one transaction each", async () => {
  const memory = createMemoryRepository({
    applications: [
      ...bulkApps(2),
      createApplication({ id: bulkApp(3), status: ApplicationStatus.ASSIGNED }),
    ],
    users: bulkUsers(2),
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput([bulkReviewer(1), bulkReviewer(2)]),
  );
  const state = memory.state;

  assert.deepEqual(result.summary, { assigned: 6, refused: 0 });
  assert.equal(result.applicationCount, 3);
  assert.equal(memory.transactionCount, 6);
  assert.equal(state.assignments.length, 6);
  assert.equal(state.assignmentEvents.length, 6);
  assert.ok(
    state.assignmentEvents.every(
      (event) => event.eventType === TimelineEventType.REVIEWER_ASSIGNED,
    ),
  );
  // One SUBMITTED -> ASSIGNED transition per submitted application, not per pair.
  assert.equal(state.statusEvents.length, 2);
  assert.ok(
    state.applications.every(
      (app) => app.record.status === ApplicationStatus.ASSIGNED,
    ),
  );
  for (const entry of result.results) {
    assert.equal(entry.outcome, "assigned");
    assert.ok(state.assignments.some((a) => a.id === (entry as { assignmentId: string }).assignmentId));
  }
});

test("processes pairs in deterministic order with application-then-reviewer locks", async () => {
  const memory = createMemoryRepository({
    applications: bulkApps(2, ApplicationStatus.ASSIGNED),
    users: bulkUsers(2),
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput([bulkReviewer(2), bulkReviewer(1)]),
  );

  assert.deepEqual(
    result.results.map((r) => `${r.applicationId}|${r.reviewerId}`),
    [
      `${bulkApp(1)}|${bulkReviewer(1)}`,
      `${bulkApp(1)}|${bulkReviewer(2)}`,
      `${bulkApp(2)}|${bulkReviewer(1)}`,
      `${bulkApp(2)}|${bulkReviewer(2)}`,
    ],
  );
  assert.deepEqual(
    memory.lockOrder,
    result.results.flatMap((r) => [
      `application:${r.applicationId}`,
      `reviewer:${r.reviewerId}`,
    ]),
  );
});

test("accepts exactly 50 eligible applications and enforces capacity across the batch", async () => {
  const reviewers = [1, 2, 3, 4, 5].map(bulkReviewer);
  const memory = createMemoryRepository({
    applications: bulkApps(50, ApplicationStatus.ASSIGNED),
    users: bulkUsers(5),
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput(reviewers),
  );

  assert.equal(result.applicationCount, 50);
  assert.equal(result.results.length, 250);
  assert.deepEqual(result.summary, { assigned: 25, refused: 225 });
  for (const reviewer of reviewers) {
    assert.equal(
      memory.state.assignments.filter((a) => a.reviewerId === reviewer).length,
      5,
    );
  }
  // The first five applications (sorted) win the slots; the rest are capacity refusals.
  assert.ok(
    result.results.every((r) =>
      r.applicationId <= bulkApp(5)
        ? r.outcome === "assigned"
        : r.outcome === "refused" && r.reason === "capacity",
    ),
  );
});

test("rejects more than 50 eligible applications before assigning anything", async () => {
  const memory = createMemoryRepository({
    applications: bulkApps(51),
    users: bulkUsers(1),
  });
  await assert.rejects(
    bulkService(memory.repository).bulkAssign(
      programOfficerId,
      bulkInput([bulkReviewer(1)]),
    ),
    BulkAssignmentTooLargeError,
  );
  assert.equal(memory.transactionCount, 0);
  assert.equal(memory.state.assignments.length, 0);
  assert.equal(memory.state.statusEvents.length, 0);
});

test("returns an empty result when no eligible applications exist", async () => {
  const memory = createMemoryRepository({
    applications: [
      createApplication({ id: bulkApp(1), status: ApplicationStatus.DECIDED }),
      createApplication({ id: bulkApp(2), archivedAt: "2026-12-02T00:00:00Z" }),
      createApplication({ id: bulkApp(3), ownerId: otherProgramOfficerId }),
    ],
    users: bulkUsers(1),
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput([bulkReviewer(1)]),
  );
  assert.deepEqual(result.results, []);
  assert.deepEqual(result.summary, { assigned: 0, refused: 0 });
  assert.equal(result.applicationCount, 0);
  assert.equal(memory.transactionCount, 0);
});

test("refuses conflict, duplicate, inactive, prior-review and capacity pairs with safe reasons only", async () => {
  const [conflicted, duplicate, inactive, reviewed, full] = [1, 2, 3, 4, 5].map(bulkReviewer);
  const free = bulkReviewer(6);
  // Reviewer 5 already holds five active slots on other applications.
  const memory = createMemoryRepository({
    applications: [
      ...bulkApps(1),
      createApplication({ id: bulkApp(90), status: ApplicationStatus.ASSIGNED }),
    ],
    users: bulkUsers(6, [3]),
    conflicts: [`${bulkApp(1)}:${conflicted}`],
    assignments: [
      createAssignment({ id: "dup", applicationId: bulkApp(1), reviewerId: duplicate }),
      ...[1, 2, 3, 4, 5].map((n) =>
        createAssignment({ id: `full-${n}`, applicationId: bulkApp(90 + n), reviewerId: full }),
      ),
    ],
    reviews: [
      { applicationId: bulkApp(1), reviewerId: reviewed, status: ReviewStatus.COMPLETED },
    ],
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    // The SUBMITTED application is listed together with an ASSIGNED one.
    bulkInput([conflicted, duplicate, inactive, reviewed, full]),
  );
  const freeResult = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput([free]),
  );
  result.results.push(...freeResult.results);
  const first = result.results.filter((r) => r.applicationId === bulkApp(1));
  const reason = (id: string) => {
    const entry = first.find((r) => r.reviewerId === id);
    return entry?.outcome === "refused" ? entry.reason : entry?.outcome;
  };

  assert.equal(reason(conflicted), "conflict");
  assert.equal(reason(duplicate), "duplicate");
  assert.equal(reason(inactive), "reviewer_ineligible");
  assert.equal(reason(reviewed), "already_reviewed");
  assert.equal(reason(full), "capacity");
  assert.equal(reason(free), "assigned");
  for (const entry of result.results.filter((r) => r.outcome === "refused")) {
    assert.deepEqual(Object.keys(entry).sort(), ["applicationId", "outcome", "reason", "reviewerId"]);
  }
  // The refused pairs left no partial state for the refused reviewers.
  assert.equal(
    memory.state.assignmentEvents.filter((e) => e.applicationId === bulkApp(1)).length,
    1,
  );
});

test("bulk assignment refuses a COMPLETED review but assigns a reviewer with only a DRAFT", async () => {
  const completed = bulkReviewer(1);
  const draft = bulkReviewer(2);
  const memory = createMemoryRepository({
    applications: bulkApps(1, ApplicationStatus.ASSIGNED),
    users: bulkUsers(2),
    reviews: [
      { applicationId: bulkApp(1), reviewerId: completed, status: ReviewStatus.COMPLETED },
      { applicationId: bulkApp(1), reviewerId: draft, status: ReviewStatus.DRAFT },
    ],
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput([completed, draft]),
  );

  assert.deepEqual(
    result.results.map((r) => (r.outcome === "refused" ? r.reason : r.outcome)),
    ["already_reviewed", "assigned"],
  );
  assert.deepEqual(memory.state.assignments.map((a) => a.reviewerId), [draft]);
});

test("a refusal rolls back only its own pair, including the SUBMITTED transition", async () => {
  const memory = createMemoryRepository({
    applications: bulkApps(1),
    users: bulkUsers(1),
    conflicts: [`${bulkApp(1)}:${bulkReviewer(1)}`],
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput([bulkReviewer(1)]),
  );
  const state = memory.state;
  assert.deepEqual(result.summary, { assigned: 0, refused: 1 });
  assert.equal(state.applications[0].record.status, ApplicationStatus.SUBMITTED);
  assert.equal(state.statusEvents.length, 0);
  assert.equal(state.assignments.length, 0);
});

test("refuses pairs whose application became non-assignable, archived or unowned after listing", async () => {
  const memory = createMemoryRepository({
    applications: [
      createApplication({ id: bulkApp(1), status: ApplicationStatus.ASSIGNED }),
      createApplication({ id: bulkApp(2), status: ApplicationStatus.DECIDED }),
      createApplication({ id: bulkApp(3), archivedAt: "2026-12-02T00:00:00Z" }),
      createApplication({ id: bulkApp(4), ownerId: otherProgramOfficerId }),
    ],
    users: bulkUsers(1),
  });
  // Simulates state changing between the eligibility listing and the pair transaction.
  const stale: BulkAssignmentRepository = {
    ...memory.repository,
    listEligibleRoundApplicationIds: async () => [1, 2, 3, 4].map(bulkApp),
  };
  const result = await bulkService(stale).bulkAssign(
    programOfficerId,
    bulkInput([bulkReviewer(1)]),
  );
  assert.deepEqual(
    result.results.map((r) => (r.outcome === "refused" ? r.reason : r.outcome)),
    ["assigned", "not_assignable", "not_assignable", "application_not_found"],
  );
  assert.equal(memory.state.assignments.length, 1);
});

test("capacity reached during the batch refuses later applications only", async () => {
  const memory = createMemoryRepository({
    applications: bulkApps(4, ApplicationStatus.ASSIGNED),
    users: bulkUsers(1),
    assignments: [1, 2, 3].map((n) =>
      createAssignment({ id: `held-${n}`, applicationId: bulkApp(80 + n), reviewerId: bulkReviewer(1) }),
    ),
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput([bulkReviewer(1)]),
  );
  assert.deepEqual(
    result.results.map((r) => (r.outcome === "refused" ? r.reason : r.outcome)),
    ["assigned", "assigned", "capacity", "capacity"],
  );
  assert.deepEqual(result.summary, { assigned: 2, refused: 2 });
});

test("an unexpected failure in one pair is sanitized, reported and does not stop other pairs", async () => {
  const memory = createMemoryRepository({
    applications: bulkApps(3),
    users: bulkUsers(1),
    failTimelineForApplication: bulkApp(2),
  });
  const reported: Array<{ operation: string; error: unknown }> = [];
  const result = await bulkService(memory.repository, reported).bulkAssign(
    programOfficerId,
    bulkInput([bulkReviewer(1)]),
  );
  const state = memory.state;

  assert.deepEqual(
    result.results.map((r) => (r.outcome === "refused" ? r.reason : r.outcome)),
    ["assigned", "unexpected_error", "assigned"],
  );
  assert.equal(reported.length, 1);
  assert.equal(reported[0].operation, "bulkAssign");
  assert.ok(!JSON.stringify(result).includes("Timeline unavailable"));
  // The failed pair's assignment and status transition were rolled back.
  const failed = state.applications.find((a) => a.record.id === bulkApp(2));
  assert.equal(failed?.record.status, ApplicationStatus.SUBMITTED);
  assert.equal(state.assignments.length, 2);
});

test("bulk assignment requires an active Program Officer and valid input", async () => {
  const memory = createMemoryRepository({
    applications: bulkApps(1),
    users: [
      createUser(programOfficerId, UserRole.PROGRAM_OFFICER, "2026-12-01T00:00:00Z"),
      createUser(bulkReviewer(1), UserRole.REVIEWER),
    ],
  });
  const bulk = bulkService(memory.repository);
  await assert.rejects(
    bulk.bulkAssign(programOfficerId, bulkInput([bulkReviewer(1)])),
    ProgramOfficerRequiredError,
  );
  await assert.rejects(
    bulk.bulkAssign(bulkReviewer(1), bulkInput([bulkReviewer(1)])),
    ProgramOfficerRequiredError,
  );
  await assert.rejects(
    bulk.bulkAssign(programOfficerId, {
      ...bulkInput([bulkReviewer(1)]),
      applicationIds: [bulkApp(1)],
    }),
  );
  assert.equal(memory.transactionCount, 0);
});

test("bulk assignment ignores applications owned by another Program Officer", async () => {
  const memory = createMemoryRepository({
    applications: [
      createApplication({ id: bulkApp(1), status: ApplicationStatus.ASSIGNED }),
      createApplication({
        id: bulkApp(2),
        status: ApplicationStatus.ASSIGNED,
        ownerId: otherProgramOfficerId,
      }),
    ],
    users: bulkUsers(1),
  });
  const result = await bulkService(memory.repository).bulkAssign(
    programOfficerId,
    bulkInput([bulkReviewer(1)]),
  );
  assert.deepEqual(result.results.map((r) => r.applicationId), [bulkApp(1)]);
  assert.equal(memory.state.assignments.length, 1);
});
