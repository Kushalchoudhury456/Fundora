import "server-only";

import { UserRole } from "@/generated/prisma/enums";
import { requireRole } from "@/lib/auth/authorization";
import { assignmentRepository } from "./prisma-repository";
import { createBulkAssignmentHandlers } from "./bulk-handlers";
import { createBulkAssignmentService } from "./bulk-service";
import { createAssignmentHandlers } from "./handlers";
import { createAssignmentService } from "./service";

export const assignmentService = createAssignmentService(assignmentRepository);

export const bulkAssignmentService =
  createBulkAssignmentService(assignmentRepository);

export const bulkAssignmentHandlers = createBulkAssignmentHandlers({
  requireProgramOfficer: () => requireRole(UserRole.PROGRAM_OFFICER),
  service: bulkAssignmentService,
});

export const assignmentHandlers = createAssignmentHandlers({
  requireProgramOfficer: () => requireRole(UserRole.PROGRAM_OFFICER),
  service: assignmentService,
});
