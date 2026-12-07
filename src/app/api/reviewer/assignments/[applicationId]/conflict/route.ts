import { reviewHandlers } from "@/lib/reviews/runtime";

export function POST(
  request: Request,
  context: { params: Promise<{ applicationId: string }> },
): Promise<Response> {
  return reviewHandlers.declareConflict(request, context);
}
