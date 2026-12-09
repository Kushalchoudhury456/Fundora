"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { OverdueAssignmentAlert } from "@/lib/assignments/service";
import {
  dismissAndRefreshOverdueAssignmentAlert,
  fetchOverdueAssignmentAlerts,
  subscribeToOverdueAlertRefresh,
} from "./overdue-assignment-alerts-client";

type OverdueAlertsContextValue = {
  alerts: OverdueAssignmentAlert[] | null;
  isLoading: boolean;
  loadError: string;
  dismissingId: string | null;
  actionError: string;
  actionStatus: string;
  refreshAlerts: () => Promise<boolean>;
  dismissAlert: (assignmentEpisodeId: string) => Promise<void>;
};

const OverdueAlertsContext =
  createContext<OverdueAlertsContextValue | null>(null);

export function useProgramOfficerOverdueAlerts(): OverdueAlertsContextValue {
  const context = useContext(OverdueAlertsContext);
  if (!context) {
    throw new Error(
      "Program Officer overdue alerts must be used within their provider.",
    );
  }
  return context;
}

export function ProgramOfficerOverdueAlertsProvider({
  children,
  enabled,
  refreshKey,
}: {
  children: ReactNode;
  enabled: boolean;
  refreshKey: string;
}) {
  const [alerts, setAlerts] = useState<OverdueAssignmentAlert[] | null>(null);
  const [isLoading, setIsLoading] = useState(enabled);
  const [loadError, setLoadError] = useState("");
  const [dismissingId, setDismissingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [actionStatus, setActionStatus] = useState("");
  const requestSequenceRef = useRef(0);
  const dismissalLockRef = useRef({ current: false });

  const refreshAlerts = useCallback(
    (): Promise<boolean> => {
      if (!enabled) {
        return Promise.resolve(false);
      }

      const requestSequence = ++requestSequenceRef.current;
      setIsLoading(true);
      setLoadError("");

      return fetchOverdueAssignmentAlerts()
        .then((result) => {
          if (requestSequence === requestSequenceRef.current) {
            setAlerts(result);
          }
          return true;
        })
        .catch((error: unknown) => {
          if (requestSequence === requestSequenceRef.current) {
            setLoadError(
              error instanceof Error
                ? error.message
                : "Overdue alerts could not be loaded. Please try again.",
            );
          }
          return false;
        })
        .finally(() => {
          if (requestSequence === requestSequenceRef.current) {
            setIsLoading(false);
          }
        });
    },
    [enabled],
  );

  const dismissAlert = useCallback(
    async (assignmentEpisodeId: string): Promise<void> => {
      if (!enabled || dismissalLockRef.current.current) {
        return;
      }

      setDismissingId(assignmentEpisodeId);
      setActionError("");
      setActionStatus("");
      requestSequenceRef.current += 1;
      setIsLoading(false);
      try {
        const result = await dismissAndRefreshOverdueAssignmentAlert(
          assignmentEpisodeId,
          dismissalLockRef.current,
        );
        if (result.status === "duplicate") {
          return;
        }

        requestSequenceRef.current += 1;
        setIsLoading(false);

        if (result.status === "refresh-failed") {
          setActionError(
            "The alert was dismissed, but the list could not be refreshed. Use Retry to update it.",
          );
          return;
        }

        setAlerts(result.alerts);
        setLoadError("");
        setActionStatus("Alert dismissed.");
      } catch (error: unknown) {
        setActionError(
          error instanceof Error
            ? error.message
            : "This alert could not be dismissed. Please refresh the list and try again.",
        );
      } finally {
        setDismissingId(null);
      }
    },
    [enabled],
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }

    void Promise.resolve().then(() => refreshAlerts());
    return subscribeToOverdueAlertRefresh(() => {
      void refreshAlerts();
    });
  }, [enabled, refreshAlerts, refreshKey]);

  return (
    <OverdueAlertsContext.Provider
      value={{
        alerts,
        isLoading,
        loadError,
        dismissingId,
        actionError,
        actionStatus,
        refreshAlerts,
        dismissAlert,
      }}
    >
      {children}
    </OverdueAlertsContext.Provider>
  );
}
