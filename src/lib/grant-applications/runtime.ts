import "server-only";

import { UserRole } from "@/generated/prisma/enums";
import { requireRole } from "@/lib/auth/authorization";
import { createApplicationHandlers } from "./handlers";
import { applicationRepository } from "./prisma-repository";
import { createApplicationService } from "./service";

export const applicationService = createApplicationService(applicationRepository);

export const applicationHandlers = createApplicationHandlers({
  requireProgramOfficer: () => requireRole(UserRole.PROGRAM_OFFICER),
  service: applicationService,
});
