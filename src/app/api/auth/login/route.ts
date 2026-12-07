import { createSession } from "@/lib/auth/session";
import {
  createLoginHandler,
  type LoginUserRecord,
} from "@/lib/auth/login-handler";
import { verifyPassword } from "@/lib/auth/password";
import { prisma } from "@/lib/prisma";

export const POST = createLoginHandler({
  findUserByEmail: async (email): Promise<LoginUserRecord | null> =>
    prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        passwordHash: true,
        role: true,
        disabledAt: true,
      },
    }),
  verifyPassword,
  createSession,
});
