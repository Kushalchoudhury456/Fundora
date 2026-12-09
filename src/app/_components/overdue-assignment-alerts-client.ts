import type { OverdueAssignmentAlert } from "@/lib/assignments/service";

export const OVERDUE_ALERTS_REFRESH_EVENT = "fundora:overdue-alerts-refresh";
export const OVERDUE_ALERTS_API_PATH = "/api/program-officer/overdue-alerts";

type Fetcher = typeof fetch;
type RequestLock = { current: boolean };
type RefreshReason = "focus" | "visible" | "changed";
type RefreshTargets = {
  window: EventTarget;
  document: EventTarget & { visibilityState: string };
};

export type DismissAndRefreshResult =
  | { status: "dismissed"; alerts: OverdueAssignmentAlert[] }
  | { status: "refresh-failed" }
  | { status: "duplicate" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDateOnly(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function parseAlert(value: unknown): OverdueAssignmentAlert | null {
  if (
    !isRecord(value) ||
    typeof value.assignmentEpisodeId !== "string" ||
    typeof value.applicationId !== "string" ||
    typeof value.organizationName !== "string" ||
    typeof value.reviewerName !== "string" ||
    !isDateOnly(value.dueDate) ||
    !isNonNegativeSafeInteger(value.dueDateRevision)
  ) {
    return null;
  }

  return {
    assignmentEpisodeId: value.assignmentEpisodeId,
    applicationId: value.applicationId,
    organizationName: value.organizationName,
    reviewerName: value.reviewerName,
    dueDate: value.dueDate,
    dueDateRevision: value.dueDateRevision,
  };
}

export function parseOverdueAssignmentAlerts(
  value: unknown,
): OverdueAssignmentAlert[] | null {
  if (!isRecord(value) || !Array.isArray(value.alerts)) {
    return null;
  }

  const alerts: OverdueAssignmentAlert[] = [];
  for (const valueAlert of value.alerts) {
    const alert = parseAlert(valueAlert);
    if (!alert) {
      return null;
    }
    alerts.push(alert);
  }

  return alerts;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function responseError(status: number, operation: "load" | "dismiss"): Error {
  if (status === 401) {
    return new Error("Your session has expired. Sign in again.");
  }
  if (status === 403) {
    return new Error("You do not have permission to access overdue alerts.");
  }
  if (operation === "dismiss" && [404, 409, 422].includes(status)) {
    return new Error(
      "This alert is no longer available to dismiss. Refresh the list and try again.",
    );
  }
  return new Error(
    operation === "load"
      ? "Overdue alerts could not be loaded. Please try again."
      : "This alert could not be dismissed. Please refresh the list and try again.",
  );
}

export async function fetchOverdueAssignmentAlerts(
  fetcher: Fetcher = fetch,
): Promise<OverdueAssignmentAlert[]> {
  let response: Response;
  try {
    response = await fetcher(OVERDUE_ALERTS_API_PATH, {
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    throw new Error(
      "We could not connect to load overdue alerts. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw responseError(response.status, "load");
  }

  const alerts = parseOverdueAssignmentAlerts(await readJson(response));
  if (!alerts) {
    throw new Error(
      "The overdue-alert response could not be verified. Please retry.",
    );
  }
  return alerts;
}

export async function dismissAndRefreshOverdueAssignmentAlert(
  assignmentEpisodeId: string,
  lock: RequestLock,
  fetcher: Fetcher = fetch,
): Promise<DismissAndRefreshResult> {
  if (lock.current) {
    return { status: "duplicate" };
  }

  lock.current = true;
  try {
    let response: Response;
    try {
      response = await fetcher(
        `${OVERDUE_ALERTS_API_PATH}/${encodeURIComponent(assignmentEpisodeId)}/dismiss`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
    } catch {
      throw new Error(
        "We could not connect to dismiss this alert. Check your connection and try again.",
      );
    }

    if (!response.ok) {
      throw responseError(response.status, "dismiss");
    }

    const payload = await readJson(response);
    if (!isRecord(payload) || payload.success !== true) {
      throw new Error(
        "The dismissal response could not be verified. Refresh the list and try again.",
      );
    }

    try {
      return {
        status: "dismissed",
        alerts: await fetchOverdueAssignmentAlerts(fetcher),
      };
    } catch {
      return { status: "refresh-failed" };
    }
  } finally {
    lock.current = false;
  }
}

export function subscribeToOverdueAlertRefresh(
  onRefresh: (reason: RefreshReason) => void,
  targets: RefreshTargets = { window, document },
): () => void {
  const onFocus = () => onRefresh("focus");
  const onVisibilityChange = () => {
    if (targets.document.visibilityState === "visible") {
      onRefresh("visible");
    }
  };
  const onChanged = () => onRefresh("changed");

  targets.window.addEventListener("focus", onFocus);
  targets.window.addEventListener(OVERDUE_ALERTS_REFRESH_EVENT, onChanged);
  targets.document.addEventListener("visibilitychange", onVisibilityChange);

  return () => {
    targets.window.removeEventListener("focus", onFocus);
    targets.window.removeEventListener(OVERDUE_ALERTS_REFRESH_EVENT, onChanged);
    targets.document.removeEventListener(
      "visibilitychange",
      onVisibilityChange,
    );
  };
}

export function notifyOverdueAlertsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OVERDUE_ALERTS_REFRESH_EVENT));
  }
}
