import type { ReactNode } from "react";
import { UserRole } from "@/generated/prisma/enums";
import type { AuthenticatedUser } from "@/lib/auth/authorization";
import { LogoutButton } from "./logout-button";
import { DashboardNavigation } from "./dashboard-navigation";
import { ProgramOfficerOverdueAlertsProvider } from "./program-officer-overdue-alerts-provider";
import {
  getDashboardNavigationLabel,
  getDashboardRoleLabel,
  type DashboardNavigationKey,
} from "./dashboard-nav-items";

type DashboardShellProps = {
  user: AuthenticatedUser;
  activeItem: DashboardNavigationKey;
  children: ReactNode;
};

function getInitials(displayName: string): string {
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return initials || "U";
}

export function DashboardShell({
  user,
  activeItem,
  children,
}: DashboardShellProps) {
  const roleLabel = getDashboardRoleLabel(user.role);
  const pageLabel = getDashboardNavigationLabel(user.role, activeItem);

  return (
    <ProgramOfficerOverdueAlertsProvider
      enabled={user.role === UserRole.PROGRAM_OFFICER}
      refreshKey={activeItem}
    >
      <div className="min-h-dvh bg-background text-foreground md:grid md:grid-cols-[5rem_minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)]">
        <DashboardNavigation activeItem={activeItem} role={user.role} />

        <div className="min-w-0">
          <header className="dashboard-gutter sticky top-0 z-20 flex min-h-20 items-center justify-between gap-4 border-b border-border bg-background/95 py-3 backdrop-blur">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-muted sm:text-sm">
                Fundora <span aria-hidden="true">/</span> {roleLabel}
              </p>
              <h1 className="truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                {pageLabel}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-3 sm:gap-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-brand-primary"
                >
                  {getInitials(user.displayName)}
                </span>
                <span className="max-w-24 min-w-0 sm:max-w-40">
                  <span className="block truncate text-xs font-semibold text-foreground sm:text-sm">
                    {user.displayName}
                  </span>
                  <span className="hidden truncate text-xs text-muted sm:block">
                    {roleLabel}
                  </span>
                </span>
              </div>
              <LogoutButton />
            </div>
          </header>

          <main className="dashboard-gutter mx-auto w-full max-w-[1600px] py-7 sm:py-9">
            {children}
          </main>
        </div>
      </div>
    </ProgramOfficerOverdueAlertsProvider>
  );
}
