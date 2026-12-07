import "server-only";

import { UserRole } from "@/generated/prisma/enums";
import { requireRole } from "@/lib/auth/authorization";
import { assignmentRepository } from "./prisma-repository";
import { createAssignmentHandlers } from "./handlers";
import { createAssignmentService } from "./service";

export const assignmentService = createAssignmentService(assignmentRepository);

export const assignmentHandlers = createAssignmentHandlers({
  requireProgramOfficer: () => requireRole(UserRole.PROGRAM_OFFICER),
  service: assignmentService,
});
