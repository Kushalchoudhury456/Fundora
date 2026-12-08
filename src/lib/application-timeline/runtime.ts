import "server-only";

import { requireUser } from "@/lib/auth/authorization";
import { createApplicationTimelineHandlers } from "./handlers";
import { createApplicationTimelineRepository } from "./prisma-repository";
import { createApplicationTimelineService } from "./service";

export const applicationTimelineService = createApplicationTimelineService(
  createApplicationTimelineRepository(),
);

export const applicationTimelineHandlers =
  createApplicationTimelineHandlers({
    requireUser,
    service: applicationTimelineService,
  });
