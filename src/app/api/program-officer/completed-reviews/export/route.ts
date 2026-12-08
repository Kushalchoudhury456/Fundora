import { reviewHandlers } from "@/lib/reviews/runtime";

export function GET(request: Request): Promise<Response> {
  return reviewHandlers.exportCompletedReviews(request);
}
