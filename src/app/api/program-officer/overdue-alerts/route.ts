import { assignmentHandlers } from "@/lib/assignments/runtime";

export function GET(): Promise<Response> {
  return assignmentHandlers.listOverdueAssignmentAlerts();
}
