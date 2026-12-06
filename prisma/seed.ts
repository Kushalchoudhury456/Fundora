import { randomBytes, scrypt } from "node:crypto";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  ApplicationStatus,
  DecisionOutcome,
  ReviewStatus,
  UserRole,
} from "../src/generated/prisma/enums";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEMO_PASSWORD = "FundoraDemo!2026-Review";
const SCRYPT_N = 32_768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;

const programOfficers = [
  {
    id: deterministicId("10000000", 1),
    email: "maya.chen@fundora.test",
    displayName: "Maya Chen",
    role: UserRole.PROGRAM_OFFICER,
  },
  {
    id: deterministicId("10000000", 2),
    email: "luis.rivera@fundora.test",
    displayName: "Luis Rivera",
    role: UserRole.PROGRAM_OFFICER,
  },
] as const;

const reviewers = [
  {
    id: deterministicId("10000001", 1),
    email: "amina.patel@fundora.test",
    displayName: "Amina Patel",
    role: UserRole.REVIEWER,
  },
  {
    id: deterministicId("10000001", 2),
    email: "marcus.green@fundora.test",
    displayName: "Marcus Green",
    role: UserRole.REVIEWER,
  },
  {
    id: deterministicId("10000001", 3),
    email: "laila.haddad@fundora.test",
    displayName: "Laila Haddad",
    role: UserRole.REVIEWER,
  },
  {
    id: deterministicId("10000001", 4),
    email: "ethan.chen@fundora.test",
    displayName: "Ethan Chen",
    role: UserRole.REVIEWER,
  },
  {
    id: deterministicId("10000001", 5),
    email: "sofia.alvarez@fundora.test",
    displayName: "Sofia Alvarez",
    role: UserRole.REVIEWER,
  },
] as const;

const allUsers = [...programOfficers, ...reviewers];

const fundingRounds = [
  {
    id: deterministicId("20000000", 1),
    name: "2026-Q3-Climate",
  },
  {
    id: deterministicId("20000000", 2),
    name: "2026-Q4-Education",
  },
  {
    id: deterministicId("20000000", 3),
    name: "2026-Q4-Health",
  },
] as const;

const organizationNames = [
  "Northstar Community Energy",
  "Riverbend Learning Collective",
  "Bright Futures Literacy Network",
  "Coastal Resilience Partnership",
  "Green Canopy Neighborhood Alliance",
  "Open Door Youth Services",
  "Cedar Grove Food Cooperative",
  "Urban Roots Community Garden",
  "Pathways to STEM Foundation",
  "Clean Air Blocks Initiative",
  "Rural Health Access Network",
  "Community Solar Works",
  "Early Readers Collaborative",
  "Safe Streets for All",
  "Harborview Wellness Project",
  "Fresh Start Family Center",
  "Waterwise Communities",
  "Inclusive Arts and Learning",
  "Healthy Homes Coalition",
  "Mountain County Mobile Care",
  "Tomorrow's Teachers Network",
  "Neighborhood Heat Action",
  "Wellness Without Barriers",
  "Blue River Conservation Group",
  "Community Nutrition Partners",
] as const;

type SeedApplication = {
  id: string;
  organizationName: string;
  contactEmail: string;
  amountRequested: string;
  submissionDate: Date;
  fundingRoundName: string;
  ownerEmail: string;
  status: ApplicationStatus;
  archivedAt: Date | null;
  updatedAt: Date;
  decisionOutcome: DecisionOutcome | null;
  decidedAt: Date | null;
  decidedByEmail: string | null;
  decisionRationale: string | null;
};

type CompletedReviewPlan = {
  applicationIndex: number;
  reviewerIndex: number;
  completedAt: Date;
};

type ActiveAssignmentPlan = {
  id: string;
  applicationIndex: number;
  reviewerIndex: number;
  assignedAt: Date;
  dueDate: Date;
};

type ConflictPlan = {
  id: string;
  applicationIndex: number;
  reviewerIndex: number;
  reason: string;
};

type SeedDataset = {
  applications: SeedApplication[];
  completedReviews: CompletedReviewPlan[];
  activeAssignments: ActiveAssignmentPlan[];
  conflicts: ConflictPlan[];
};

function deterministicId(prefix: string, number: number): string {
  return `${prefix}-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
}

function utcMidnight(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(utcMidnight(date).getTime() + days * DAY_MS);
}

function dateInRecentIsoWeek(weeksAgo: number, executionDate: Date): Date {
  const today = utcMidnight(executionDate);
  const isoWeekday = (today.getUTCDay() + 6) % 7;
  const monday = new Date(today.getTime() - isoWeekday * DAY_MS);
  const weekdayToUse = Math.min(isoWeekday, 3);

  return new Date(
    monday.getTime() - weeksAgo * 7 * DAY_MS + weekdayToUse * DAY_MS,
  );
}

function decimalAmountFromCents(cents: number): string {
  const whole = Math.floor(cents / 100);
  const fraction = (cents % 100).toString().padStart(2, "0");

  return `${whole}.${fraction}`;
}

function buildDataset(executionDate: Date): SeedDataset {
  const archivedApplicationIndexes = new Set([6, 14]);
  const applications = organizationNames.map((organizationName, index) => {
    const status =
      index < 5
        ? ApplicationStatus.SUBMITTED
        : index < 10
          ? ApplicationStatus.ASSIGNED
          : index < 17
            ? ApplicationStatus.UNDER_REVIEW
            : ApplicationStatus.DECIDED;
    const decisionWeekOffset = index - 17;
    const decidedAt =
      status === ApplicationStatus.DECIDED
        ? dateInRecentIsoWeek(7 - decisionWeekOffset, executionDate)
        : null;
    const decisionOutcome =
      status === ApplicationStatus.DECIDED
        ? index % 2 === 0
          ? DecisionOutcome.FUNDED
          : DecisionOutcome.REJECTED
        : null;
    const fundingRound =
      index < 8
        ? fundingRounds[0]
        : index < 17
          ? fundingRounds[1]
          : fundingRounds[2];
    const submissionReference = decidedAt ?? executionDate;
    const submissionOffset =
      status === ApplicationStatus.DECIDED
        ? -(35 + (index % 10))
        : -(10 + (index % 10));

    return {
      id: deterministicId("30000000", index + 1),
      organizationName,
      contactEmail: `contact${index + 1}@example.org`,
      amountRequested: decimalAmountFromCents(2_500_000 + index * 250_000),
      submissionDate: addUtcDays(submissionReference, submissionOffset),
      fundingRoundName: fundingRound.name,
      ownerEmail: programOfficers[index % programOfficers.length].email,
      status,
      archivedAt: archivedApplicationIndexes.has(index)
        ? addUtcDays(executionDate, -3)
        : null,
      updatedAt: executionDate,
      decisionOutcome,
      decidedAt,
      decidedByEmail:
        status === ApplicationStatus.DECIDED
          ? programOfficers[index % programOfficers.length].email
          : null,
      decisionRationale:
        decisionOutcome === DecisionOutcome.FUNDED
          ? "Recommended for funding based on community impact, feasibility, and a clear budget."
          : decisionOutcome === DecisionOutcome.REJECTED
            ? "Not selected in this round after review of impact, feasibility, and budget."
            : null,
    };
  });

  const completedReviews: CompletedReviewPlan[] = [];
  const underReviewReviewerIndexes = [
    [1, 2, 3],
    [0, 1, 4],
  ];

  underReviewReviewerIndexes.forEach((reviewerIndexes, applicationOffset) => {
    reviewerIndexes.forEach((reviewerIndex, position) => {
      completedReviews.push({
        applicationIndex: 10 + applicationOffset,
        reviewerIndex,
        completedAt: addUtcDays(executionDate, -(6 - position)),
      });
    });
  });

  for (let applicationIndex = 17; applicationIndex < 25; applicationIndex += 1) {
    const application = applications[applicationIndex];
    if (!application.decidedAt) {
      throw new Error("A decided seed application is missing decidedAt.");
    }

    for (let position = 0; position < 3; position += 1) {
      completedReviews.push({
        applicationIndex,
        reviewerIndex: (applicationIndex + position) % reviewers.length,
        completedAt: addUtcDays(application.decidedAt, -(6 + position)),
      });
    }
  }

  const activeSpecs = [
    { applicationIndex: 5, reviewerIndex: 0, dueOffset: -7 },
    { applicationIndex: 6, reviewerIndex: 0, dueOffset: -5 },
    { applicationIndex: 7, reviewerIndex: 0, dueOffset: -2 },
    { applicationIndex: 8, reviewerIndex: 0, dueOffset: 4 },
    { applicationIndex: 9, reviewerIndex: 0, dueOffset: 7 },
    { applicationIndex: 12, reviewerIndex: 1, dueOffset: 8 },
    { applicationIndex: 12, reviewerIndex: 4, dueOffset: 8 },
    { applicationIndex: 13, reviewerIndex: 2, dueOffset: 9 },
    { applicationIndex: 14, reviewerIndex: 4, dueOffset: 8 },
    { applicationIndex: 15, reviewerIndex: 1, dueOffset: 10 },
    { applicationIndex: 15, reviewerIndex: 3, dueOffset: 10 },
    { applicationIndex: 16, reviewerIndex: 2, dueOffset: 9 },
    { applicationIndex: 16, reviewerIndex: 4, dueOffset: 8 },
  ];
  const activeAssignments = activeSpecs.map((spec, index) => ({
    id: deterministicId("50000001", index + 1),
    applicationIndex: spec.applicationIndex,
    reviewerIndex: spec.reviewerIndex,
    assignedAt: addUtcDays(
      executionDate,
      Math.min(-3, spec.dueOffset - 10),
    ),
    dueDate: addUtcDays(executionDate, spec.dueOffset),
  }));

  const conflicts: ConflictPlan[] = [
    {
      id: deterministicId("60000000", 1),
      applicationIndex: 6,
      reviewerIndex: 4,
      reason:
        "The reviewer serves on the board of the applicant organization.",
    },
    {
      id: deterministicId("60000000", 2),
      applicationIndex: 14,
      reviewerIndex: 3,
      reason:
        "The reviewer has a recent consulting relationship with the applicant.",
    },
  ];

  return { applications, completedReviews, activeAssignments, conflicts };
}

function validateDataset(dataset: SeedDataset, executionDate: Date): void {
  const { applications, completedReviews, activeAssignments, conflicts } =
    dataset;
  const requiredStatusCounts = new Map<ApplicationStatus, number>([
    [ApplicationStatus.SUBMITTED, 5],
    [ApplicationStatus.ASSIGNED, 5],
    [ApplicationStatus.UNDER_REVIEW, 7],
    [ApplicationStatus.DECIDED, 8],
  ]);
  const actualStatusCounts = new Map<ApplicationStatus, number>();

  for (const application of applications) {
    actualStatusCounts.set(
      application.status,
      (actualStatusCounts.get(application.status) ?? 0) + 1,
    );
    if (!/^[1-9]\d*\.\d{2}$/.test(application.amountRequested)) {
      throw new Error("Seed application amounts must be exact decimal strings.");
    }
  }

  if (
    applications.length !== 25 ||
    completedReviews.length !== 30 ||
    activeAssignments.length !== 13 ||
    conflicts.length < 2
  ) {
    throw new Error("Seed dataset is missing the required application or conflict count.");
  }

  for (const [status, count] of requiredStatusCounts) {
    if (actualStatusCounts.get(status) !== count) {
      throw new Error(`Seed dataset has an incorrect ${status} application count.`);
    }
  }

  if (applications.filter((application) => application.archivedAt).length < 2) {
    throw new Error("Seed dataset must include at least two archived applications.");
  }

  const conflictPairs = new Set(
    conflicts.map(
      (conflict) => `${conflict.applicationIndex}:${conflict.reviewerIndex}`,
    ),
  );
  const reviewPairs = new Set<string>();

  for (const review of completedReviews) {
    const pair = `${review.applicationIndex}:${review.reviewerIndex}`;
    if (reviewPairs.has(pair)) {
      throw new Error("Seed dataset contains duplicate application/reviewer reviews.");
    }
    if (conflictPairs.has(pair)) {
      throw new Error("A reviewer with a conflict is assigned to that application.");
    }
    if (!(review.completedAt instanceof Date)) {
      throw new Error("Every completed seed review must have a completion date.");
    }
    reviewPairs.add(pair);
  }

  const activeCountsByReviewer = new Map<number, number>();
  const today = utcMidnight(executionDate);
  const overdueAssignments = activeAssignments.filter(
    (assignment) => assignment.dueDate < today,
  );

  for (const assignment of activeAssignments) {
    const pair = `${assignment.applicationIndex}:${assignment.reviewerIndex}`;
    const application = applications[assignment.applicationIndex];
    if (
      application.status !== ApplicationStatus.ASSIGNED &&
      application.status !== ApplicationStatus.UNDER_REVIEW
    ) {
      throw new Error("An active reviewer assignment has an invalid application status.");
    }
    if (reviewPairs.has(pair)) {
      throw new Error("Seed dataset contains more than one review per application/reviewer.");
    }
    if (conflictPairs.has(pair)) {
      throw new Error("A conflicted reviewer cannot receive an active assignment.");
    }
    reviewPairs.add(pair);
    activeCountsByReviewer.set(
      assignment.reviewerIndex,
      (activeCountsByReviewer.get(assignment.reviewerIndex) ?? 0) + 1,
    );
  }

  if (
    overdueAssignments.length < 3 ||
    [...activeCountsByReviewer.values()].some((count) => count > 5) ||
    activeCountsByReviewer.get(0) !== 5
  ) {
    throw new Error("Seed assignments do not satisfy the overdue or capacity scenarios.");
  }

  const completedCountByApplication = new Map<number, number>();
  for (const review of completedReviews) {
    completedCountByApplication.set(
      review.applicationIndex,
      (completedCountByApplication.get(review.applicationIndex) ?? 0) + 1,
    );
  }

  const qualifyingUnderReview = applications.filter(
    (application, index) =>
      application.status === ApplicationStatus.UNDER_REVIEW &&
      (completedCountByApplication.get(index) ?? 0) >= 3,
  );
  const decidedWithoutThreshold = applications.some(
    (application, index) =>
      application.status === ApplicationStatus.DECIDED &&
      (completedCountByApplication.get(index) ?? 0) < 3,
  );

  if (qualifyingUnderReview.length < 2 || decidedWithoutThreshold) {
    throw new Error("Seed decisions and completed reviews do not satisfy the review threshold.");
  }
}

function derivePasswordHash(password: string): Promise<string> {
  const salt = randomBytes(16);

  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      SCRYPT_KEY_LENGTH,
      {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
        maxmem: 64 * 1024 * 1024,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(
          [
            "scrypt",
            SCRYPT_N,
            SCRYPT_R,
            SCRYPT_P,
            salt.toString("base64url"),
            derivedKey.toString("base64url"),
          ].join("$"),
        );
      },
    );
  });
}

function requiredId(
  idsByKey: Map<string, string>,
  key: string,
  recordType: string,
): string {
  const id = idsByKey.get(key);
  if (!id) {
    throw new Error(`Missing persisted ${recordType} for ${key}.`);
  }
  return id;
}

function createSeedPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to run the seed.");
  }

  const adapter = new PrismaNeon({ connectionString });
  return new PrismaClient({ adapter });
}

async function main(): Promise<void> {
  const executionDate = new Date();
  const dataset = buildDataset(executionDate);
  validateDataset(dataset, executionDate);

  const usersWithHashes: Array<
    (typeof allUsers)[number] & { passwordHash: string }
  > = [];
  for (const user of allUsers) {
    usersWithHashes.push({
      ...user,
      passwordHash: await derivePasswordHash(DEMO_PASSWORD),
    });
  }

  const prisma = createSeedPrismaClient();

  try {
    const inserted = await prisma.$transaction(async (transaction) => {
      const persistedUsers = await Promise.all(
        usersWithHashes.map((user) =>
          transaction.user.upsert({
            where: { email: user.email },
            update: {},
            create: user,
            select: { id: true, email: true, role: true },
          }),
        ),
      );
      const userIdsByEmail = new Map(
        persistedUsers.map((user) => [user.email, user.id]),
      );

      for (const user of persistedUsers) {
        const expected = allUsers.find((candidate) => candidate.email === user.email);
        if (!expected || user.role !== expected.role) {
          throw new Error(`Seed account has an unexpected role: ${user.email}.`);
        }
      }

      const persistedRounds = await Promise.all(
        fundingRounds.map((round) =>
          transaction.fundingRound.upsert({
            where: { name: round.name },
            update: {},
            create: round,
            select: { id: true, name: true },
          }),
        ),
      );
      const roundIdsByName = new Map(
        persistedRounds.map((round) => [round.name, round.id]),
      );

      const applicationRows = dataset.applications.map((application) => ({
        id: application.id,
        organizationName: application.organizationName,
        contactEmail: application.contactEmail,
        amountRequested: application.amountRequested,
        submissionDate: application.submissionDate,
        fundingRoundId: requiredId(
          roundIdsByName,
          application.fundingRoundName,
          "funding round",
        ),
        ownerId: requiredId(userIdsByEmail, application.ownerEmail, "owner"),
        status: application.status,
        archivedAt: application.archivedAt,
        updatedAt: application.updatedAt,
        decisionOutcome: application.decisionOutcome,
        decidedAt: application.decidedAt,
        decidedById: application.decidedByEmail
          ? requiredId(userIdsByEmail, application.decidedByEmail, "decision maker")
          : null,
        decisionRationale: application.decisionRationale,
      }));
      const applicationInsert = await transaction.grantApplication.createMany({
        data: applicationRows,
        skipDuplicates: true,
      });

      const conflictRows = dataset.conflicts.map((conflict) => ({
        id: conflict.id,
        applicationId: dataset.applications[conflict.applicationIndex].id,
        reviewerId: requiredId(
          userIdsByEmail,
          reviewers[conflict.reviewerIndex].email,
          "reviewer",
        ),
        reason: conflict.reason,
      }));
      const conflictInsert = await transaction.conflictDeclaration.createMany({
        data: conflictRows,
        skipDuplicates: true,
      });

      const reviewerIds = reviewers.map((reviewer) =>
        requiredId(userIdsByEmail, reviewer.email, "reviewer"),
      );
      const applicationIds = dataset.applications.map(
        (application) => application.id,
      );
      const plannedReviewPairs = new Set([
        ...dataset.completedReviews.map((review) => {
          const applicationId =
            dataset.applications[review.applicationIndex].id;
          const reviewerId = reviewerIds[review.reviewerIndex];
          return `${applicationId}:${reviewerId}`;
        }),
        ...dataset.activeAssignments.map((assignment) => {
          const applicationId =
            dataset.applications[assignment.applicationIndex].id;
          const reviewerId = reviewerIds[assignment.reviewerIndex];
          return `${applicationId}:${reviewerId}`;
        }),
      ]);
      const existingConflicts =
        await transaction.conflictDeclaration.findMany({
          where: {
            applicationId: { in: applicationIds },
            reviewerId: { in: reviewerIds },
          },
          select: { applicationId: true, reviewerId: true },
        });

      if (
        existingConflicts.some((conflict) =>
          plannedReviewPairs.has(
            `${conflict.applicationId}:${conflict.reviewerId}`,
          ),
        )
      ) {
        throw new Error(
          "An existing conflict declaration prevents a planned reviewer assignment.",
        );
      }

      const completedReviewRows = dataset.completedReviews.map(
        (review, index) => {
          const application =
            dataset.applications[review.applicationIndex];
          const reviewer = reviewers[review.reviewerIndex];
          const scoreOffset = (review.applicationIndex + review.reviewerIndex) % 3;

          return {
            id: deterministicId("40000000", index + 1),
            applicationId: application.id,
            reviewerId: requiredId(
              userIdsByEmail,
              reviewer.email,
              "reviewer",
            ),
            impactScore: 3 + scoreOffset,
            feasibilityScore: 3 + ((scoreOffset + 1) % 3),
            budgetJustificationScore: 3 + ((scoreOffset + 2) % 3),
            comments: `The proposal from ${application.organizationName} presents a clear community benefit and a workable implementation plan.`,
            status: ReviewStatus.COMPLETED,
            createdAt: addUtcDays(review.completedAt, -14),
            updatedAt: review.completedAt,
            completedAt: review.completedAt,
          };
        },
      );
      const draftReviewRows = dataset.activeAssignments.map(
        (assignment, index) => ({
          id: deterministicId(
            "40000001",
            dataset.completedReviews.length + index + 1,
          ),
          applicationId:
            dataset.applications[assignment.applicationIndex].id,
          reviewerId: requiredId(
            userIdsByEmail,
            reviewers[assignment.reviewerIndex].email,
            "reviewer",
          ),
          impactScore: null,
          feasibilityScore: null,
          budgetJustificationScore: null,
          comments: null,
          status: ReviewStatus.DRAFT,
          createdAt: assignment.assignedAt,
          updatedAt: assignment.assignedAt,
          completedAt: null,
        }),
      );
      const reviewInsert = await transaction.review.createMany({
        data: [...completedReviewRows, ...draftReviewRows],
        skipDuplicates: true,
      });

      const persistedReviews = await transaction.review.findMany({
        where: {
          applicationId: { in: applicationIds },
          reviewerId: { in: reviewerIds },
        },
        select: {
          applicationId: true,
          reviewerId: true,
          status: true,
          impactScore: true,
          feasibilityScore: true,
          budgetJustificationScore: true,
          comments: true,
          completedAt: true,
        },
      });
      const persistedReviewsByPair = new Map(
        persistedReviews.map((review) => [
          `${review.applicationId}:${review.reviewerId}`,
          review,
        ]),
      );

      for (const expected of [...completedReviewRows, ...draftReviewRows]) {
        const key = `${expected.applicationId}:${expected.reviewerId}`;
        const persisted = persistedReviewsByPair.get(key);
        if (!persisted) {
          throw new Error("A planned seed review was not persisted.");
        }

        if (expected.status === ReviewStatus.COMPLETED) {
          const scores = [
            persisted.impactScore,
            persisted.feasibilityScore,
            persisted.budgetJustificationScore,
          ];
          if (
            persisted.status !== ReviewStatus.COMPLETED ||
            scores.some((score) => score === null || score < 1 || score > 5) ||
            !persisted.comments?.trim() ||
            !persisted.completedAt ||
            persisted.completedAt.getTime() !== expected.completedAt?.getTime()
          ) {
            throw new Error(
              "An existing review conflicts with the required completed seed review.",
            );
          }
        } else if (
          persisted.status !== ReviewStatus.DRAFT ||
          persisted.completedAt !== null
        ) {
          throw new Error(
            "An existing review conflicts with the required draft seed review.",
          );
        }
      }

      const completedAssignmentRows = completedReviewRows.map(
        (review, index) => {
          const completedAt = review.completedAt;
          if (!completedAt) {
            throw new Error("A completed review is missing completedAt.");
          }

          return {
            id: deterministicId("50000000", index + 1),
            applicationId: review.applicationId,
            reviewerId: review.reviewerId,
            assignedById: requiredId(
              userIdsByEmail,
              programOfficers[index % programOfficers.length].email,
              "assigning program officer",
            ),
            dueDate: addUtcDays(completedAt, 7),
            dueDateRevision: 1,
            assignedAt: addUtcDays(completedAt, -14),
            removedAt: null,
            completedAt,
          };
        },
      );
      const activeAssignmentRows = dataset.activeAssignments.map(
        (assignment) => ({
          id: assignment.id,
          applicationId:
            dataset.applications[assignment.applicationIndex].id,
          reviewerId: requiredId(
            userIdsByEmail,
            reviewers[assignment.reviewerIndex].email,
            "reviewer",
          ),
          assignedById: requiredId(
            userIdsByEmail,
            programOfficers[
              assignment.applicationIndex % programOfficers.length
            ].email,
            "assigning program officer",
          ),
          dueDate: assignment.dueDate,
          dueDateRevision: 1,
          assignedAt: assignment.assignedAt,
          removedAt: null,
          completedAt: null,
        }),
      );

      const existingActiveAssignments =
        await transaction.reviewerAssignmentEpisode.findMany({
          where: {
            reviewerId: { in: reviewerIds },
            removedAt: null,
            completedAt: null,
          },
          select: { id: true, applicationId: true, reviewerId: true },
        });
      const existingActivePairs = new Set(
        existingActiveAssignments.map(
          (assignment) =>
            `${assignment.applicationId}:${assignment.reviewerId}`,
        ),
      );
      const existingPlannedEpisodes =
        await transaction.reviewerAssignmentEpisode.findMany({
          where: {
            id: { in: activeAssignmentRows.map((assignment) => assignment.id) },
          },
          select: { id: true },
        });
      const existingEpisodeIds = new Set(
        existingPlannedEpisodes.map((assignment) => assignment.id),
      );
      const projectedActiveCounts = new Map<number, number>();

      for (const [reviewerIndex, reviewerId] of reviewerIds.entries()) {
        projectedActiveCounts.set(
          reviewerIndex,
          existingActiveAssignments.filter(
            (assignment) => assignment.reviewerId === reviewerId,
          ).length,
        );
      }

      for (const assignment of activeAssignmentRows) {
        const pair = `${assignment.applicationId}:${assignment.reviewerId}`;
        const isNewEpisode =
          !existingActivePairs.has(pair) &&
          !existingEpisodeIds.has(assignment.id);
        if (isNewEpisode) {
          const reviewerIndex = reviewerIds.indexOf(assignment.reviewerId);
          projectedActiveCounts.set(
            reviewerIndex,
            (projectedActiveCounts.get(reviewerIndex) ?? 0) + 1,
          );
        }
      }

      if ([...projectedActiveCounts.values()].some((count) => count > 5)) {
        throw new Error(
          "The seed would exceed the five-active-assignment limit for a reviewer.",
        );
      }

      const assignmentInsert =
        await transaction.reviewerAssignmentEpisode.createMany({
          data: [...completedAssignmentRows, ...activeAssignmentRows],
          skipDuplicates: true,
        });
      const persistedEpisodes =
        await transaction.reviewerAssignmentEpisode.findMany({
          where: {
            applicationId: { in: applicationIds },
            reviewerId: { in: reviewerIds },
          },
          select: {
            applicationId: true,
            reviewerId: true,
            removedAt: true,
            completedAt: true,
          },
        });
      const activeEpisodePairs = new Set(
        persistedEpisodes
          .filter(
            (episode) =>
              episode.removedAt === null && episode.completedAt === null,
          )
          .map((episode) => `${episode.applicationId}:${episode.reviewerId}`),
      );
      const completedEpisodePairs = new Set(
        persistedEpisodes
          .filter((episode) => episode.completedAt !== null)
          .map((episode) => `${episode.applicationId}:${episode.reviewerId}`),
      );

      if (
        activeAssignmentRows.some(
          (assignment) =>
            !activeEpisodePairs.has(
              `${assignment.applicationId}:${assignment.reviewerId}`,
            ),
        ) ||
        completedAssignmentRows.some(
          (assignment) =>
            !completedEpisodePairs.has(
              `${assignment.applicationId}:${assignment.reviewerId}`,
            ),
        )
      ) {
        throw new Error(
          "A seed assignment episode conflicts with existing assignment history.",
        );
      }

      return {
        applications: applicationInsert.count,
        conflicts: conflictInsert.count,
        reviews: reviewInsert.count,
        assignments: assignmentInsert.count,
      };
    }, {
      maxWait: 10_000,
      timeout: 30_000,
    });

    console.info(
      `Fundora seed complete. New rows: ${inserted.applications} applications, ${inserted.conflicts} conflicts, ${inserted.reviews} reviews, and ${inserted.assignments} assignment episodes. Existing records were preserved.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message.replace(
          /(postgres(?:ql)?:\/\/)[^\s@]+@/gi,
          "$1[redacted]@",
        )}`
      : "Unknown error.";
  console.error(`Fundora seed failed: ${message}`);
  process.exitCode = 1;
});
