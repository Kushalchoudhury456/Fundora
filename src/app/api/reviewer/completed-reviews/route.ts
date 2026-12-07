import { reviewHandlers } from "@/lib/reviews/runtime";

export function GET(): Promise<Response> {
  return reviewHandlers.listCompletedReviews();
}
