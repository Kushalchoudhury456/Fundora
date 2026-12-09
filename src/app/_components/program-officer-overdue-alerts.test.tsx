import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UserRole } from "@/generated/prisma/enums";
import type { OverdueAssignmentAlert } from "@/lib/assignments/service";
import { DashboardNavigationView } from "./dashboard-navigation";
import {
  dismissAndRefreshOverdueAssignmentAlert,
  fetchOverdueAssignmentAlerts,
  OVERDUE_ALERTS_API_PATH,
  OVERDUE_ALERTS_REFRESH_EVENT,
  parseOverdueAssignmentAlerts,
  subscribeToOverdueAlertRefresh,
} from "./overdue-assignment-alerts-client";
import { postApplicationArchiveTransition } from "./grant-application-state-control";
import { ProgramOfficerOverdueAlertsView } from "./program-officer-overdue-alerts";

const alert: OverdueAssignmentAlert = {
  assignmentEpisodeId: "00000000-0000-4000-8000-000000000040",
  applicationId: "00000000-0000-4000-8000-000000000020",
  organizationName: "Evergreen Foundation",
  reviewerName: "Reviewer One",
  dueDate: "2026-12-01",
  dueDateRevision: 2,
};

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderView(
  overrides: Partial<Parameters<typeof ProgramOfficerOverdueAlertsView>[0]> = {},
) {
  return renderToStaticMarkup(
    createElement(ProgramOfficerOverdueAlertsView, {
      alerts: [],
      isLoading: false,
      loadError: "",
      dismissingId: null,
      actionError: "",
      actionStatus: "",
      onDismiss: () => undefined,
      onRetry: () => undefined,
      ...overrides,
    }),
  );
}

test("fetches and projects the alert API response without caching or extra fields", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const alerts = await fetchOverdueAssignmentAlerts(async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return jsonResponse({
      alerts: [
        {
          ...alert,
          email: "private@example.test",
          reviewerId: "private-reviewer-id",
        },
      ],
    });
  });

  assert.equal(requestUrl, OVERDUE_ALERTS_API_PATH);
  assert.equal(requestInit?.cache, "no-store");
  assert.equal(requestInit?.credentials, "same-origin");
  assert.deepEqual(alerts, [alert]);
  assert.equal("email" in alerts[0], false);
  assert.equal("reviewerId" in alerts[0], false);
});

test("rejects malformed alert payloads and invalid date-only values", async () => {
  assert.equal(
    parseOverdueAssignmentAlerts({
      alerts: [{ ...alert, dueDate: "2026-02-30" }],
    }),
    null,
  );
  assert.equal(parseOverdueAssignmentAlerts({ alerts: {} }), null);
  await assert.rejects(
    fetchOverdueAssignmentAlerts(async () =>
      jsonResponse({ alerts: [{ ...alert, dueDateRevision: "2" }] }),
    ),
    /response could not be verified/,
  );
});

test("renders loading, empty, retryable error, and dismissal feedback states", () => {
  const loading = renderView({ alerts: null, isLoading: true });
  const empty = renderView({ alerts: [] });
  const failed = renderView({
    alerts: null,
    loadError: "Overdue alerts could not be loaded. Please try again.",
  });
  const dismissalFailed = renderView({
    alerts: [alert],
    actionError: "This alert could not be dismissed. Please refresh the list.",
  });

  assert.match(loading, /role="status">Loading overdue alerts/);
  assert.match(empty, /no overdue reviewer assignments right now/);
  assert.match(failed, /role="alert"/);
  assert.match(failed, />Retry loading alerts<\/button>/);
  assert.match(dismissalFailed, /Evergreen Foundation/);
  assert.match(dismissalFailed, /role="alert">This alert could not be dismissed/);
});

test("renders safe assignment fields with a UTC date-only value and pending dismissal state", () => {
  const markup = renderView({
    alerts: [
      {
        ...alert,
        applicationId: "application/id",
        organizationName: '<script>alert("x")</script>',
      },
    ],
    dismissingId: alert.assignmentEpisodeId,
  });

  assert.match(markup, /href="\/program-officer\/applications\/application%2Fid"/);
  assert.match(markup, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.doesNotMatch(markup, /<script>/);
  assert.match(markup, /Reviewer One/);
  assert.match(markup, /Dec 1, 2026/);
  assert.match(markup, /Due-date revision:/);
  assert.match(markup, /Dismissing…/);
  assert.match(markup, /<button[^>]*disabled=""[^>]*>Dismissing/);
});

test("does not render an archived marker for overdue-alert entries", () => {
  const markup = renderView({ alerts: [alert] });

  assert.match(markup, /Evergreen Foundation/);
  assert.doesNotMatch(markup, />Archived<\/span>/);
});

test("archive and restore refresh the alert list and navigation badge", async () => {
  const windowTarget = new EventTarget();
  const documentTarget = Object.assign(new EventTarget(), {
    visibilityState: "hidden",
  });
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: windowTarget,
  });

  let archived = false;
  let visibleAlerts: OverdueAssignmentAlert[] = [alert];
  const refreshes: Promise<void>[] = [];
  const unsubscribe = subscribeToOverdueAlertRefresh(
    () => {
      refreshes.push(
        fetchOverdueAssignmentAlerts(async () =>
          jsonResponse({ alerts: archived ? [] : [alert] }),
        ).then((alerts) => {
          visibleAlerts = alerts;
        }),
      );
    },
    { window: windowTarget, document: documentTarget },
  );

  try {
    for (const action of ["archive", "restore"] as const) {
      const response = await postApplicationArchiveTransition(
        "application/id",
        action,
        async (input, init) => {
          assert.equal(
            String(input),
            `/api/applications/application%2Fid/${action}`,
          );
          assert.equal(init?.method, "POST");
          archived = action === "archive";
          return jsonResponse({ success: true });
        },
      );
      assert.equal(response.ok, true);
      await refreshes[refreshes.length - 1];

      const navigation = renderToStaticMarkup(
        createElement(DashboardNavigationView, {
          role: UserRole.PROGRAM_OFFICER,
          activeItem: "overdue-alerts",
          overdueAlertCount: visibleAlerts.length,
        }),
      );
      assert.match(
        navigation,
        new RegExp(
          `Overdue alerts, ${archived ? 0 : 1} overdue alert${archived ? "s" : ""}`,
        ),
      );
    }

    assert.equal(refreshes.length, 2);
  } finally {
    unsubscribe();
    if (originalWindow) {
      Object.defineProperty(globalThis, "window", originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});

test("dismisses then reloads the alert list from GET", async () => {
  const lock = { current: false };
  const calls: Array<{ url: string; method: string }> = [];
  const result = await dismissAndRefreshOverdueAssignmentAlert(
    alert.assignmentEpisodeId,
    lock,
    async (input, init) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(input), method });
      return method === "POST"
        ? jsonResponse({ success: true })
        : jsonResponse({ alerts: [] });
    },
  );

  assert.equal(result.status, "dismissed");
  if (result.status === "dismissed") {
    assert.deepEqual(result.alerts, []);
    const navigation = renderToStaticMarkup(
      createElement(DashboardNavigationView, {
        role: UserRole.PROGRAM_OFFICER,
        activeItem: "overdue-alerts",
        overdueAlertCount: result.alerts.length,
      }),
    );
    const page = renderView({ alerts: result.alerts });
    assert.match(navigation, /Overdue alerts, 0 overdue alerts/);
    assert.match(page, /no overdue reviewer assignments right now/);
  }
  assert.deepEqual(calls, [
    {
      url: `${OVERDUE_ALERTS_API_PATH}/${alert.assignmentEpisodeId}/dismiss`,
      method: "POST",
    },
    { url: OVERDUE_ALERTS_API_PATH, method: "GET" },
  ]);
  assert.equal(lock.current, false);
});

test("keeps dismissal failures safe and does not reload the list", async () => {
  const lock = { current: false };
  let calls = 0;
  await assert.rejects(
    dismissAndRefreshOverdueAssignmentAlert(
      alert.assignmentEpisodeId,
      lock,
      async () => {
        calls += 1;
        return jsonResponse(
          { error: "DATABASE_URL=private-secret" },
          500,
        );
      },
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.doesNotMatch(error.message, /DATABASE_URL|private-secret/);
      return true;
    },
  );
  assert.equal(calls, 1);
  assert.equal(lock.current, false);
});

test("prevents duplicate dismissal while POST and refresh are pending", async () => {
  const lock = { current: false };
  let resolvePost: ((response: Response) => void) | undefined;
  let calls = 0;
  const fetcher: typeof fetch = async (_input, init) => {
    calls += 1;
    if (init?.method === "POST") {
      return new Promise<Response>((resolve) => {
        resolvePost = resolve;
      });
    }
    return jsonResponse({ alerts: [] });
  };

  const first = dismissAndRefreshOverdueAssignmentAlert(
    alert.assignmentEpisodeId,
    lock,
    fetcher,
  );
  assert.equal(lock.current, true);
  assert.deepEqual(
    await dismissAndRefreshOverdueAssignmentAlert(
      alert.assignmentEpisodeId,
      lock,
      fetcher,
    ),
    { status: "duplicate" },
  );
  assert.equal(calls, 1);
  resolvePost?.(jsonResponse({ success: true }));
  assert.equal((await first).status, "dismissed");
  assert.equal(calls, 2);
  assert.equal(lock.current, false);
});

test("reports a completed dismissal when its follow-up GET cannot be verified", async () => {
  const result = await dismissAndRefreshOverdueAssignmentAlert(
    alert.assignmentEpisodeId,
    { current: false },
    async (_input, init) =>
      init?.method === "POST"
        ? jsonResponse({ success: true })
        : jsonResponse({ alerts: "invalid" }),
  );

  assert.deepEqual(result, { status: "refresh-failed" });
});

test("refreshes on focus, visible state, and alert-changing events only", () => {
  const windowTarget = new EventTarget();
  const documentTarget = Object.assign(new EventTarget(), {
    visibilityState: "hidden",
  });
  const reasons: string[] = [];
  const unsubscribe = subscribeToOverdueAlertRefresh(
    (reason) => reasons.push(reason),
    { window: windowTarget, document: documentTarget },
  );

  windowTarget.dispatchEvent(new Event("focus"));
  documentTarget.dispatchEvent(new Event("visibilitychange"));
  documentTarget.visibilityState = "visible";
  documentTarget.dispatchEvent(new Event("visibilitychange"));
  windowTarget.dispatchEvent(new Event(OVERDUE_ALERTS_REFRESH_EVENT));
  unsubscribe();
  windowTarget.dispatchEvent(new Event("focus"));

  assert.deepEqual(reasons, ["focus", "visible", "changed"]);
});
