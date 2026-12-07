import "server-only";

import { redirect } from "next/navigation";
import { getCurrentUser, type AuthenticatedUser } from "./authorization";
import { getRoleLandingPath } from "./roles";
import type { UserRole } from "../../generated/prisma/enums";

export async function requirePageUser(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return user;
}

export async function requirePageRole(
  role: UserRole,
): Promise<AuthenticatedUser> {
  const user = await requirePageUser();
  if (user.role !== role) {
    redirect(getRoleLandingPath(user.role));
  }

  return user;
}
