import "server-only";

import { UserRole } from "@/generated/prisma/enums";
import { requireRole } from "@/lib/auth/authorization";
import { createReviewHandlers } from "./handlers";
import { reviewRepository } from "./prisma-repository";
import { createReviewService } from "./service";

export const reviewService = createReviewService(reviewRepository);

export const reviewHandlers = createReviewHandlers({
  requireReviewer: () => requireRole(UserRole.REVIEWER),
  requireProgramOfficer: () => requireRole(UserRole.PROGRAM_OFFICER),
  service: reviewService,
});
