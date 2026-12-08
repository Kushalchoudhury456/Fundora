import type { Prisma } from "@/generated/prisma/client";
import type { ApplicationListQuery } from "./validation";

// The sort field is a member of the validated allowlist, never a client-supplied
// Prisma path. `id` is always the final key so pages are deterministic.
export function buildApplicationOrderBy(
  query: Pick<ApplicationListQuery, "sort" | "direction">,
): Prisma.GrantApplicationOrderByWithRelationInput[] {
  return [
    { [query.sort]: query.direction },
    { id: "asc" },
  ];
}
