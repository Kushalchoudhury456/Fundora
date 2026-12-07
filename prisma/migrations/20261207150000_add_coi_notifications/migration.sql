CREATE TABLE "in_app_notifications" (
    "id" UUID NOT NULL,
    "programOfficerId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "conflictDeclarationId" UUID NOT NULL,
    "message" VARCHAR(240) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(6),

    CONSTRAINT "in_app_notifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "in_app_notifications_conflictDeclarationId_key"
    ON "in_app_notifications"("conflictDeclarationId");

CREATE INDEX "in_app_notifications_programOfficerId_readAt_createdAt_idx"
    ON "in_app_notifications"("programOfficerId", "readAt", "createdAt");

CREATE INDEX "in_app_notifications_applicationId_createdAt_idx"
    ON "in_app_notifications"("applicationId", "createdAt");

ALTER TABLE "in_app_notifications"
    ADD CONSTRAINT "in_app_notifications_programOfficerId_fkey"
    FOREIGN KEY ("programOfficerId") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "in_app_notifications"
    ADD CONSTRAINT "in_app_notifications_applicationId_fkey"
    FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "in_app_notifications"
    ADD CONSTRAINT "in_app_notifications_conflictDeclarationId_fkey"
    FOREIGN KEY ("conflictDeclarationId") REFERENCES "conflict_declarations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
