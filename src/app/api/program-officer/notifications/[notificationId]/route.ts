import { reviewHandlers } from "@/lib/reviews/runtime";

export function PATCH(
  request: Request,
  context: { params: Promise<{ notificationId: string }> },
): Promise<Response> {
  return reviewHandlers.markNotificationRead(request, context);
}
