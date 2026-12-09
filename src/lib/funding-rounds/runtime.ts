import "server-only";

import { UserRole } from "@/generated/prisma/enums";
import { requireRole } from "@/lib/auth/authorization";
import { fundingRoundRepository } from "./prisma-repository";
import { createFundingRoundHandlers } from "./handlers";
import { createFundingRoundService } from "./service";

export const fundingRoundService =
  createFundingRoundService(fundingRoundRepository);

export const fundingRoundHandlers = createFundingRoundHandlers({
  requireProgramOfficer: () => requireRole(UserRole.PROGRAM_OFFICER),
  service: fundingRoundService,
});
