"use client";

import Link from "next/link";
import { useState } from "react";
import { formatApplicationDate } from "./grant-application-format";
import type { ProgramOfficerNotification } from "@/lib/reviews/service";

export function ConflictNotificationSection({
  initialNotifications,
}: {
  initialNotifications: ProgramOfficerNotification[];
}) {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [error, setError] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  async function markAsRead(notificationId: string) {
    setError("");
    setSubmittingId(notificationId);
    try {
      const response = await fetch(
        `/api/program-officer/notifications/${encodeURIComponent(notificationId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ read: true }),
        },
      );
      if (!response.ok) {
        setError("This notification could not be updated. Please try again.");
        return;
      }
      setNotifications((current) =>
        current.map((notification) =>
          notification.id === notificationId
            ? { ...notification, readAt: new Date().toISOString() }
            : notification,
        ),
      );
    } catch {
      setError("We couldn't connect. Check your connection and try again.");
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <section aria-labelledby="coi-notifications-heading" className="surface-card p-5 sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <h2 className="text-lg font-semibold" id="coi-notifications-heading">
            Conflict notifications
          </h2>
          <p className="mt-1 text-sm text-muted">
            Notifications for conflicts declared on applications you own.
          </p>
        </div>
        <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-brand-primary">
          {notifications.filter((notification) => !notification.readAt).length} unread
        </span>
      </div>

      {notifications.length === 0 ? (
        <p className="py-5 text-sm text-muted">No conflict notifications yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {notifications.map((notification) => (
            <li
              className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              key={notification.id}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {notification.message}
                  {!notification.readAt ? (
                    <span className="ml-2 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                      New
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-sm text-muted">
                  <Link
                    className="font-semibold text-brand-primary underline-offset-4 hover:underline"
                    href={`/program-officer/applications/${encodeURIComponent(notification.applicationId)}`}
                  >
                    {notification.application.organizationName}
                  </Link>
                  <span aria-hidden="true"> · </span>
                  {formatApplicationDate(notification.createdAt)}
                </p>
              </div>
              {!notification.readAt ? (
                <button
                  className="button-secondary min-h-10 shrink-0 px-3"
                  disabled={submittingId === notification.id}
                  onClick={() => markAsRead(notification.id)}
                  type="button"
                >
                  {submittingId === notification.id ? "Updating…" : "Mark as read"}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p aria-live="assertive" className="mt-3 text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
