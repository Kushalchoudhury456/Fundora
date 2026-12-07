import { revokeSession } from "@/lib/auth/session";
import { createLogoutHandler } from "@/lib/auth/logout-handler";

export const POST = createLogoutHandler(revokeSession);
