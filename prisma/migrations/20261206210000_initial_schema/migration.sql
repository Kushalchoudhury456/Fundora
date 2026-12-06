-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('PROGRAM_OFFICER', 'REVIEWER');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('SUBMITTED', 'ASSIGNED', 'UNDER_REVIEW', 'DECIDED');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('DRAFT', 'COMPLETED');

-- CreateEnum
CREATE TYPE "DecisionOutcome" AS ENUM ('FUNDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TimelineEventType" AS ENUM ('APPLICATION_CREATED', 'STATUS_CHANGED', 'REVIEWER_ASSIGNED', 'REVIEWER_REMOVED', 'COMMENT', 'CONFLICT_DECLARED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabledAt" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "funding_rounds" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "funding_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_applications" (
    "id" UUID NOT NULL,
    "organizationName" TEXT NOT NULL,
    "contactEmail" VARCHAR(320) NOT NULL,
    "amountRequested" DECIMAL(12,2) NOT NULL,
    "submissionDate" DATE NOT NULL,
    "fundingRoundId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'SUBMITTED',
    "archivedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "decisionOutcome" "DecisionOutcome",
    "decidedAt" TIMESTAMPTZ(6),
    "decidedById" UUID,
    "decisionRationale" TEXT,

    CONSTRAINT "grant_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviewer_assignment_episodes" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "assignedById" UUID NOT NULL,
    "dueDate" DATE NOT NULL,
    "dueDateRevision" INTEGER NOT NULL DEFAULT 1,
    "assignedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),

    CONSTRAINT "reviewer_assignment_episodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "impactScore" INTEGER,
    "feasibilityScore" INTEGER,
    "budgetJustificationScore" INTEGER,
    "comments" TEXT,
    "status" "ReviewStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "completedAt" TIMESTAMPTZ(6),

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conflict_declarations" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conflict_declarations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timeline_events" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "assignmentEpisodeId" UUID,
    "eventType" "TimelineEventType" NOT NULL,
    "payload" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timeline_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_dismissals" (
    "id" UUID NOT NULL,
    "assignmentEpisodeId" UUID NOT NULL,
    "programOfficerId" UUID NOT NULL,
    "dismissedRevision" INTEGER NOT NULL,
    "dismissedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_dismissals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "funding_rounds_name_key" ON "funding_rounds"("name");

-- CreateIndex
CREATE INDEX "grant_applications_fundingRoundId_status_idx" ON "grant_applications"("fundingRoundId", "status");

-- CreateIndex
CREATE INDEX "grant_applications_ownerId_idx" ON "grant_applications"("ownerId");

-- CreateIndex
CREATE INDEX "grant_applications_submissionDate_idx" ON "grant_applications"("submissionDate");

-- CreateIndex
CREATE INDEX "grant_applications_amountRequested_idx" ON "grant_applications"("amountRequested");

-- CreateIndex
CREATE INDEX "grant_applications_status_idx" ON "grant_applications"("status");

-- CreateIndex
CREATE INDEX "grant_applications_archivedAt_status_idx" ON "grant_applications"("archivedAt", "status");

-- CreateIndex
CREATE INDEX "reviewer_assignment_episodes_reviewerId_removedAt_completed_idx" ON "reviewer_assignment_episodes"("reviewerId", "removedAt", "completedAt");

-- CreateIndex
CREATE INDEX "reviewer_assignment_episodes_applicationId_idx" ON "reviewer_assignment_episodes"("applicationId");

-- CreateIndex
CREATE INDEX "reviewer_assignment_episodes_dueDate_removedAt_completedAt_idx" ON "reviewer_assignment_episodes"("dueDate", "removedAt", "completedAt");

-- CreateIndex
CREATE INDEX "reviews_applicationId_status_idx" ON "reviews"("applicationId", "status");

-- CreateIndex
CREATE INDEX "reviews_reviewerId_status_idx" ON "reviews"("reviewerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_applicationId_reviewerId_key" ON "reviews"("applicationId", "reviewerId");

-- CreateIndex
CREATE INDEX "conflict_declarations_reviewerId_idx" ON "conflict_declarations"("reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX "conflict_declarations_applicationId_reviewerId_key" ON "conflict_declarations"("applicationId", "reviewerId");

-- CreateIndex
CREATE INDEX "timeline_events_applicationId_createdAt_idx" ON "timeline_events"("applicationId", "createdAt");

-- CreateIndex
CREATE INDEX "timeline_events_actorId_createdAt_idx" ON "timeline_events"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "alert_dismissals_programOfficerId_dismissedAt_idx" ON "alert_dismissals"("programOfficerId", "dismissedAt");

-- CreateIndex
CREATE UNIQUE INDEX "alert_dismissals_assignmentEpisodeId_programOfficerId_dismi_key" ON "alert_dismissals"("assignmentEpisodeId", "programOfficerId", "dismissedRevision");

-- AddForeignKey
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_fundingRoundId_fkey" FOREIGN KEY ("fundingRoundId") REFERENCES "funding_rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_assignment_episodes" ADD CONSTRAINT "reviewer_assignment_episodes_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_assignment_episodes" ADD CONSTRAINT "reviewer_assignment_episodes_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_assignment_episodes" ADD CONSTRAINT "reviewer_assignment_episodes_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conflict_declarations" ADD CONSTRAINT "conflict_declarations_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conflict_declarations" ADD CONSTRAINT "conflict_declarations_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_assignmentEpisodeId_fkey" FOREIGN KEY ("assignmentEpisodeId") REFERENCES "reviewer_assignment_episodes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_dismissals" ADD CONSTRAINT "alert_dismissals_assignmentEpisodeId_fkey" FOREIGN KEY ("assignmentEpisodeId") REFERENCES "reviewer_assignment_episodes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_dismissals" ADD CONSTRAINT "alert_dismissals_programOfficerId_fkey" FOREIGN KEY ("programOfficerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Custom integrity constraints
ALTER TABLE "grant_applications"
    ADD CONSTRAINT "grant_applications_amount_requested_positive_check"
    CHECK ("amountRequested" > 0);

ALTER TABLE "users"
    ADD CONSTRAINT "users_email_lowercase_check"
    CHECK ("email" = lower("email"));

ALTER TABLE "reviewer_assignment_episodes"
    ADD CONSTRAINT "reviewer_assignment_episodes_lifecycle_check"
    CHECK (NOT ("removedAt" IS NOT NULL AND "completedAt" IS NOT NULL)),
    ADD CONSTRAINT "reviewer_assignment_episodes_due_date_revision_check"
    CHECK ("dueDateRevision" >= 1);

CREATE UNIQUE INDEX "reviewer_assignment_episodes_active_application_reviewer_key"
    ON "reviewer_assignment_episodes" ("applicationId", "reviewerId")
    WHERE "removedAt" IS NULL AND "completedAt" IS NULL;

ALTER TABLE "reviews"
    ADD CONSTRAINT "reviews_impact_score_range_check"
    CHECK ("impactScore" IS NULL OR "impactScore" BETWEEN 1 AND 5),
    ADD CONSTRAINT "reviews_feasibility_score_range_check"
    CHECK ("feasibilityScore" IS NULL OR "feasibilityScore" BETWEEN 1 AND 5),
    ADD CONSTRAINT "reviews_budget_justification_score_range_check"
    CHECK ("budgetJustificationScore" IS NULL OR "budgetJustificationScore" BETWEEN 1 AND 5),
    ADD CONSTRAINT "reviews_completion_state_check"
    CHECK (
        (
            "status" = 'DRAFT'
            AND "completedAt" IS NULL
        )
        OR
        (
            "status" = 'COMPLETED'
            AND "impactScore" IS NOT NULL
            AND "feasibilityScore" IS NOT NULL
            AND "budgetJustificationScore" IS NOT NULL
            AND "comments" IS NOT NULL
            AND "comments" ~ '[^[:space:]]'
            AND "completedAt" IS NOT NULL
        )
    );

ALTER TABLE "conflict_declarations"
    ADD CONSTRAINT "conflict_declarations_reason_nonblank_check"
    CHECK ("reason" ~ '[^[:space:]]');

ALTER TABLE "alert_dismissals"
    ADD CONSTRAINT "alert_dismissals_dismissed_revision_check"
    CHECK ("dismissedRevision" >= 1);

-- Assignment episodes preserve history. Incomplete episodes remain editable; once completed,
-- they are immutable. Hard deletion and truncation are prohibited for every episode.
CREATE FUNCTION "public"."protect_reviewer_assignment_episode"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION USING
            ERRCODE = '55000',
            MESSAGE = 'Reviewer assignment episodes cannot be deleted; preserve assignment history.';
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD."completedAt" IS NOT NULL THEN
            RAISE EXCEPTION USING
                ERRCODE = '55000',
                MESSAGE = 'Completed reviewer assignment episodes are immutable.';
        END IF;

        IF OLD."completedAt" IS NULL
            AND NEW."completedAt" IS NOT NULL
            AND (
                OLD."id" IS DISTINCT FROM NEW."id"
                OR OLD."applicationId" IS DISTINCT FROM NEW."applicationId"
                OR OLD."reviewerId" IS DISTINCT FROM NEW."reviewerId"
                OR OLD."assignedById" IS DISTINCT FROM NEW."assignedById"
                OR OLD."dueDate" IS DISTINCT FROM NEW."dueDate"
                OR OLD."dueDateRevision" IS DISTINCT FROM NEW."dueDateRevision"
                OR OLD."assignedAt" IS DISTINCT FROM NEW."assignedAt"
                OR OLD."removedAt" IS DISTINCT FROM NEW."removedAt"
            )
        THEN
            RAISE EXCEPTION USING
                ERRCODE = '55000',
                MESSAGE = 'Completing an assignment episode cannot change any other column.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE FUNCTION "public"."prevent_reviewer_assignment_episode_truncate"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION USING
        ERRCODE = '55000',
        MESSAGE = 'Reviewer assignment episodes cannot be truncated; preserve assignment history.';
END;
$$;

CREATE TRIGGER "reviewer_assignment_episodes_protect_history"
    BEFORE UPDATE OR DELETE ON "reviewer_assignment_episodes"
    FOR EACH ROW
    EXECUTE FUNCTION "public"."protect_reviewer_assignment_episode"();

CREATE TRIGGER "reviewer_assignment_episodes_prevent_truncate"
    BEFORE TRUNCATE ON "reviewer_assignment_episodes"
    FOR EACH STATEMENT
    EXECUTE FUNCTION "public"."prevent_reviewer_assignment_episode_truncate"();

-- Draft reviews may be edited and completed. Completed reviews are immutable.
CREATE FUNCTION "public"."protect_completed_review"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD."status" = 'COMPLETED' THEN
        IF TG_OP = 'DELETE' THEN
            RAISE EXCEPTION USING
                ERRCODE = '55000',
                MESSAGE = 'Completed reviews cannot be deleted.';
        END IF;

        RAISE EXCEPTION USING
            ERRCODE = '55000',
            MESSAGE = 'Completed reviews are immutable.';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "reviews_protect_completed"
    BEFORE UPDATE OR DELETE ON "reviews"
    FOR EACH ROW
    EXECUTE FUNCTION "public"."protect_completed_review"();

CREATE FUNCTION "public"."prevent_review_truncate"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION USING
        ERRCODE = '55000',
        MESSAGE = 'Reviews cannot be truncated; preserve completed review history.';
END;
$$;

CREATE TRIGGER "reviews_prevent_truncate"
    BEFORE TRUNCATE ON "reviews"
    FOR EACH STATEMENT
    EXECUTE FUNCTION "public"."prevent_review_truncate"();

-- Timeline events are append-only, including against TRUNCATE.
CREATE FUNCTION "public"."reject_timeline_event_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION USING
        ERRCODE = '55000',
        MESSAGE = format('timeline_events is append-only; %s is not permitted.', TG_OP);
END;
$$;

CREATE TRIGGER "timeline_events_reject_update_delete"
    BEFORE UPDATE OR DELETE ON "timeline_events"
    FOR EACH ROW
    EXECUTE FUNCTION "public"."reject_timeline_event_mutation"();

CREATE TRIGGER "timeline_events_reject_truncate"
    BEFORE TRUNCATE ON "timeline_events"
    FOR EACH STATEMENT
    EXECUTE FUNCTION "public"."reject_timeline_event_mutation"();
