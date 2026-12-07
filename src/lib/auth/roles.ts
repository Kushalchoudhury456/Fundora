import { UserRole } from "../../generated/prisma/enums";

export function getRoleLandingPath(role: UserRole): string {
  switch (role) {
    case UserRole.PROGRAM_OFFICER:
      return "/program-officer";
    case UserRole.REVIEWER:
      return "/reviewer";
  }

  throw new Error("Unsupported user role.");
}
