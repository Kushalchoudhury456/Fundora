import "server-only";

import type { UserRole } from "../../generated/prisma/enums";
import { getSession, type SessionPrincipal } from "./session";

export type AuthenticatedUser = {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
};

export interface AuthorizationDependencies {
  getSession: () => Promise<SessionPrincipal | null>;
  findEnabledUserById: (userId: string) => Promise<AuthenticatedUser | null>;
}

export class UnauthenticatedError extends Error {
  constructor() {
    super("Authentication is required.");
    this.name = "UnauthenticatedError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("The authenticated user does not have permission.");
    this.name = "ForbiddenError";
  }
}

export function createAuthorizationService(
  dependencies: AuthorizationDependencies,
) {
  async function getCurrentUser(): Promise<AuthenticatedUser | null> {
    const session = await dependencies.getSession();
    if (!session) {
      return null;
    }

    return dependencies.findEnabledUserById(session.userId);
  }

  async function requireUser(): Promise<AuthenticatedUser> {
    const user = await getCurrentUser();
    if (!user) {
      throw new UnauthenticatedError();
    }

    return user;
  }

  async function requireRole(
    roles: UserRole | readonly UserRole[],
  ): Promise<AuthenticatedUser> {
    const user = await requireUser();
    const allowedRoles = typeof roles === "string" ? [roles] : roles;
    if (!allowedRoles.includes(user.role)) {
      throw new ForbiddenError();
    }

    return user;
  }

  return { getCurrentUser, requireUser, requireRole };
}

const authorizationService = createAuthorizationService({
  getSession,
  async findEnabledUserById(userId) {
    const { prisma } = await import("../prisma");
    return prisma.user.findFirst({
      where: { id: userId, disabledAt: null },
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
      },
    });
  },
});

export const { getCurrentUser, requireUser, requireRole } =
  authorizationService;

export function authErrorResponse(error: unknown): Response | null {
  if (error instanceof UnauthenticatedError) {
    return Response.json({ error: "Authentication required." }, { status: 401 });
  }
  if (error instanceof ForbiddenError) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  return null;
}
