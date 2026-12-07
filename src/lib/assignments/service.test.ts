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
  AssignmentNotRemovableError,
  AssignmentNotActiveError,
  AssignmentNotFoundError,
  AssignmentRemovalConflictError,
  ApplicationNotAssignableError,
  createAssignmentService,
  DuplicateActiveAssignmentError,
  ProgramOfficerRequiredError,
  ReviewerAssignmentCapacityError,
  ReviewerNotEligibleError,
  type AssignmentDueDateTimelineEvent,
  type AssignmentRecord,
  type AssignmentRepository,
  type AssignmentRemovalTimelineEvent,
  type AssignmentTimelineEvent,
  type AssignmentTransaction,
  type AssignmentUser,
} from "./service";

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
    reviewStatus?: ReviewStatus;
  } = {},
): FixtureAssignment {
  return {
    id: options.id ?? "fixture-assignment",
    applicationId: options.applicationId ?? otherApplicationId,
    reviewerId: options.reviewerId ?? reviewerId,
    reviewerName: `Reviewer ${options.reviewerId ?? reviewerId}`,
    assignedById: options.assignedById ?? programOfficerId,
    dueDate,
    dueDateRevision: 1,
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
  conflicts?: string[];
  failAssignmentTimeline?: boolean;
  failDueDateTimeline?: boolean;
  failRemovalTimeline?: boolean;
  returnNullOnRemoval?: boolean;
} = {}) {
  type State = {
    applications: StoredApplication[];
    users: AssignmentUser[];
    assignments: FixtureAssignment[];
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
    conflicts: options.conflicts ?? [],
    statusEvents: [],
    assignmentEvents: [],
    dueDateEvents: [],
    removalEvents: [],
  };
  const lockOrder: string[] = [];
  const reviewerLocks = new Map<string, Promise<void>>();
  let nextAssignmentId = 1;
  let failAssignmentTimeline = options.failAssignmentTimeline ?? false;
  let failDueDateTimeline = options.failDueDateTimeline ?? false;
  let failRemovalTimeline = options.failRemovalTimeline ?? false;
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

  const repository: AssignmentRepository = {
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
    async transaction<T>(
      work: (transaction: AssignmentTransaction) => Promise<T>,
    ): Promise<T> {
      const working = clone(state);
      const releases: Array<() => void> = [];
      try {
        const transaction: AssignmentTransaction = {
          async lockApplication(id) {
            lockOrder.push(`application:${id}`);
          },
          async lockReviewer(id) {
            lockOrder.push(`reviewer:${id}`);
            releases.push(await acquireReviewerLock(id));
            working.assignments = clone(state.assignments);
            working.conflicts = clone(state.conflicts);
          },
          async findUser(id) {
            const user = working.users.find((candidate) => candidate.id === id);
            return user ? clone(user) : null;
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
            if (failAssignmentTimeline) {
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
