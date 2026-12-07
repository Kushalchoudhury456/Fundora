import "server-only";

import { isSameOriginRequest } from "./request-security";

export function createLogoutHandler(
  revokeSession: () => Promise<void>,
): (request: Request) => Promise<Response> {
  return async function POST(request: Request): Promise<Response> {
    if (!isSameOriginRequest(request)) {
      return Response.json({ error: "Invalid request." }, { status: 403 });
    }

    try {
      await revokeSession();
      return Response.json({ success: true });
    } catch {
      return Response.json(
        { error: "Sign-out is temporarily unavailable." },
        { status: 500 },
      );
    }
  };
}
