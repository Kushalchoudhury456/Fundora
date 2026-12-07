import { reviewHandlers } from "@/lib/reviews/runtime";

export function PUT(
  request: Request,
  context: { params: Promise<{ applicationId: string }> },
): Promise<Response> {
  return reviewHandlers.saveDraft(request, context);
}
