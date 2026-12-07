import "server-only";

import type { UserRole } from "../../generated/prisma/enums";
import { isLoginPassword, normalizeLoginEmail } from "./login-input";
import { hasJsonContentType, isSameOriginRequest } from "./request-security";
import { getRoleLandingPath } from "./roles";

const DUMMY_PASSWORD_HASH = [
  "scrypt",
  "32768",
  "8",
  "1",
  Buffer.alloc(16).toString("base64url"),
  Buffer.alloc(64).toString("base64url"),
].join("$");
const MAX_REQUEST_LENGTH = 8 * 1024;

export type LoginUserRecord = {
  id: string;
  passwordHash: string;
  role: UserRole;
  disabledAt: Date | null;
};

export type LoginHandlerDependencies = {
  findUserByEmail: (email: string) => Promise<LoginUserRecord | null>;
  verifyPassword: (password: string, encodedHash: unknown) => Promise<boolean>;
  createSession: (userId: string) => Promise<void>;
};

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type RequestBodyResult =
  | { kind: "body"; text: string }
  | { kind: "too-large" }
  | { kind: "invalid" };

async function readRequestBody(request: Request): Promise<RequestBodyResult> {
  if (!request.body) {
    return { kind: "body", text: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let tooLarge = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      if (value.byteLength > MAX_REQUEST_LENGTH - totalBytes) {
        tooLarge = true;
        break;
      }

      totalBytes += value.byteLength;
      chunks.push(value);
    }
  } catch {
    return { kind: "invalid" };
  } finally {
    if (tooLarge) {
      try {
        await reader.cancel();
      } catch {
        // Cancellation is best-effort; the oversized response remains authoritative.
      }
    }
    reader.releaseLock();
  }

  if (tooLarge) {
    return { kind: "too-large" };
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return {
      kind: "body",
      text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    };
  } catch {
    return { kind: "invalid" };
  }
}

export function createLoginHandler(dependencies: LoginHandlerDependencies) {
  return async function POST(request: Request): Promise<Response> {
    if (!isSameOriginRequest(request)) {
      return jsonError("Invalid request.", 403);
    }
    if (!hasJsonContentType(request)) {
      return jsonError("Unsupported media type.", 415);
    }

    const contentLength = request.headers.get("content-length");
    if (contentLength !== null) {
      const length = Number(contentLength);
      if (!Number.isSafeInteger(length) || length < 0) {
        return jsonError("Invalid request.", 400);
      }
      if (length > MAX_REQUEST_LENGTH) {
        return jsonError("Invalid request.", 413);
      }
    }

    const requestBody = await readRequestBody(request);
    if (requestBody.kind === "too-large") {
      return jsonError("Invalid request.", 413);
    }
    if (requestBody.kind === "invalid") {
      return jsonError("Invalid request.", 400);
    }

    let body: unknown;
    try {
      body = JSON.parse(requestBody.text);
    } catch {
      return jsonError("Invalid request.", 400);
    }

    if (!isRecord(body)) {
      return jsonError("Invalid request.", 400);
    }

    const email = normalizeLoginEmail(body.email);
    if (!email || !isLoginPassword(body.password)) {
      return jsonError("Enter a valid email and password.", 400);
    }

    try {
      const user = await dependencies.findUserByEmail(email);
      const passwordMatches = await dependencies.verifyPassword(
        body.password,
        user?.passwordHash ?? DUMMY_PASSWORD_HASH,
      );

      if (!user || !passwordMatches || user.disabledAt !== null) {
        return jsonError("Invalid email or password.", 401);
      }

      await dependencies.createSession(user.id);
      return Response.json({
        redirectTo: getRoleLandingPath(user.role),
      });
    } catch {
      return jsonError("Sign-in is temporarily unavailable.", 500);
    }
  };
}
