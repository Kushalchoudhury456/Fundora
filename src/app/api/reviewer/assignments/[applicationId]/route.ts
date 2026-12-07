import { reviewHandlers } from "@/lib/reviews/runtime";

export function GET(
  request: Request,
  context: { params: Promise<{ applicationId: string }> },
): Promise<Response> {
  return reviewHandlers.getAssignment(request, context);
}
