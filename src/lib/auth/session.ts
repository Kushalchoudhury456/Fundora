import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";

const TOKEN_LENGTH = 32;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type SessionRecord = {
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
};

export type SessionPrincipal = {
  userId: string;
  expiresAt: Date;
};

export type NewSession = {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
};

export interface SessionRepository {
  create(session: NewSession): Promise<void>;
  findByTokenHash(tokenHash: string, now: Date): Promise<SessionRecord | null>;
  revokeByTokenHash(tokenHash: string, revokedAt: Date): Promise<void>;
}

export type SessionCookieOptions = {
  expires: Date;
  httpOnly: true;
  maxAge: number;
  path: "/";
  sameSite: "lax";
  secure: boolean;
};

export interface SessionCookieStore {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options: SessionCookieOptions): void;
  delete(name: string): void;
}

export type SessionDependencies = {
  repository: SessionRepository;
  getCookies: () => Promise<SessionCookieStore>;
  now?: () => Date;
  generateToken?: () => string;
  environment?: string;
  ensureRequestTime?: () => Promise<void>;
};

export function generateSessionToken(): string {
  return randomBytes(TOKEN_LENGTH).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function getSessionCookieName(
  environment: string | undefined = process.env.NODE_ENV,
): string {
  return environment === "production"
    ? "__Host-fundora_session"
    : "fundora_session";
}

export function getSessionCookieOptions(
  expiresAt: Date,
  environment: string | undefined = process.env.NODE_ENV,
): SessionCookieOptions {
  return {
    expires: expiresAt,
    httpOnly: true,
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: environment === "production",
  };
}

function isSessionToken(value: string): boolean {
  if (!TOKEN_PATTERN.test(value)) {
    return false;
  }

  const decoded = Buffer.from(value, "base64url");
  return (
    decoded.length === TOKEN_LENGTH &&
    decoded.toString("base64url") === value
  );
}

const prismaSessionRepository: SessionRepository = {
  async create(session) {
    const { prisma } = await import("../prisma");
    await prisma.session.create({
      data: session,
      select: { id: true },
    });
  },

  async findByTokenHash(tokenHash, now) {
    const { prisma } = await import("../prisma");
    return prisma.session.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      select: {
        userId: true,
        expiresAt: true,
        revokedAt: true,
      },
    });
  },

  async revokeByTokenHash(tokenHash, revokedAt) {
    const { prisma } = await import("../prisma");
    await prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt },
    });
  },
};

export function createSessionService(dependencies: SessionDependencies) {
  const now = dependencies.now ?? (() => new Date());
  const createToken = dependencies.generateToken ?? generateSessionToken;
  const environment = () => dependencies.environment ?? process.env.NODE_ENV;
  const cookieName = () => getSessionCookieName(environment());

  return {
    async createSession(userId: string): Promise<void> {
      const cookieStore = await dependencies.getCookies();
      const token = createToken();
      if (!isSessionToken(token)) {
        throw new Error("Session token generator returned an invalid token.");
      }

      const expiresAt = new Date(now().getTime() + SESSION_TTL_MS);
      await dependencies.repository.create({
        userId,
        tokenHash: hashSessionToken(token),
        expiresAt,
      });

      cookieStore.set(
        cookieName(),
        token,
        getSessionCookieOptions(expiresAt, environment()),
      );
    },

    async getSession(): Promise<SessionPrincipal | null> {
      const cookieStore = await dependencies.getCookies();
      const token = cookieStore.get(cookieName())?.value;
      if (!token || !isSessionToken(token)) {
        return null;
      }

      await dependencies.ensureRequestTime?.();
      const currentTime = now();
      const session = await dependencies.repository.findByTokenHash(
        hashSessionToken(token),
        currentTime,
      );
      if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= currentTime.getTime()
      ) {
        return null;
      }

      return {
        userId: session.userId,
        expiresAt: session.expiresAt,
      };
    },

    async revokeSession(): Promise<void> {
      const cookieStore = await dependencies.getCookies();
      const name = cookieName();
      const token = cookieStore.get(name)?.value;

      try {
        if (token && isSessionToken(token)) {
          await dependencies.repository.revokeByTokenHash(
            hashSessionToken(token),
            now(),
          );
        }
      } finally {
        const expiredAt = new Date(0);
        cookieStore.set(name, "", {
          ...getSessionCookieOptions(expiredAt, environment()),
          maxAge: 0,
        });
      }
    },
  };
}

const sessionService = createSessionService({
  repository: prismaSessionRepository,
  getCookies: async () => await cookies(),
  ensureRequestTime: async () => await connection(),
});

export const createSession = sessionService.createSession;
export const getSession = sessionService.getSession;
export const revokeSession = sessionService.revokeSession;
