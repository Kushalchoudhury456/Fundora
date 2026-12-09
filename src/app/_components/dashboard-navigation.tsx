"use client";

import Link from "next/link";
import type { UserRole } from "@/generated/prisma/enums";
import { useProgramOfficerOverdueAlerts } from "./program-officer-overdue-alerts-provider";
import {
  dashboardNavigationItems,
  getDashboardRoleLabel,
  type DashboardNavigationIcon,
  type DashboardNavigationKey,
  type DashboardNavigationItem,
} from "./dashboard-nav-items";

type DashboardNavigationProps = {
  role: UserRole;
  activeItem: DashboardNavigationKey;
};

const navigationIcons: Record<DashboardNavigationIcon, React.ReactNode> = {
  overview: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  applications: (
    <>
      <path d="M7 3.75h7l4 4v12.5H7z" />
      <path d="M14 3.75v4h4M10 12h5M10 15.5h5" />
    </>
  ),
  rounds: (
    <>
      <path d="M4 6.5 12 3l8 3.5-8 3.5z" />
      <path d="m4 11.5 8 3.5 8-3.5M4 16.5l8 3.5 8-3.5" />
    </>
  ),
  assignments: (
    <>
      <rect x="5" y="4.5" width="14" height="16" rx="2" />
      <path d="M9 4.5v-1h6v1M8.5 11h7M8.5 14.5h4M15 16l1.5 1.5L20 14" />
    </>
  ),
  analytics: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
};

function NavigationLinks({
  items,
  activeItem,
  compact,
  overdueAlertCount,
  countUnavailable,
}: {
  items: readonly DashboardNavigationItem[];
  activeItem: DashboardNavigationKey;
  compact: boolean;
  overdueAlertCount: number | null;
  countUnavailable: boolean;
}) {
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const labelClass = compact ? "sr-only lg:not-sr-only" : "";
        const icon = (
          <svg
            aria-hidden="true"
            className="size-5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.7"
            viewBox="0 0 24 24"
          >
            {navigationIcons[item.icon]}
          </svg>
        );
        const isAlertItem = item.key === "overdue-alerts";
        const label = <span className={labelClass}>{item.label}</span>;
        const badgeLabel =
          isAlertItem && overdueAlertCount !== null
            ? `${item.label}, ${overdueAlertCount} overdue ${
                overdueAlertCount === 1 ? "alert" : "alerts"
              }`
            : isAlertItem && countUnavailable
              ? `${item.label}, alert count unavailable`
              : undefined;
        const badge = isAlertItem && overdueAlertCount !== null &&
          overdueAlertCount > 0 ? (
          <span
            aria-hidden="true"
            className="ml-auto inline-flex min-w-5 shrink-0 justify-center rounded-full bg-accent px-1 py-0.5 text-[0.625rem] font-bold leading-none text-brand-primary"
          >
            {overdueAlertCount > 99 ? "99+" : overdueAlertCount}
          </span>
        ) : isAlertItem && countUnavailable ? (
          <span
            aria-hidden="true"
            className="ml-auto inline-flex min-w-5 shrink-0 justify-center rounded-full bg-amber-100 px-1 py-0.5 text-[0.625rem] font-bold leading-none text-amber-900"
          >
            !
          </span>
        ) : null;

        return (
          <li key={item.key}>
            <Link
              aria-current={item.key === activeItem ? "page" : undefined}
              aria-label={badgeLabel}
              className="dashboard-nav-link"
              href={item.href}
              title={compact ? item.label : undefined}
            >
              {icon}
              {label}
              {badge}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function DashboardNavigationView({
  role,
  activeItem,
  overdueAlertCount = null,
  countUnavailable = false,
}: DashboardNavigationProps & {
  overdueAlertCount?: number | null;
  countUnavailable?: boolean;
}) {
  const roleLabel = getDashboardRoleLabel(role);
  const items = dashboardNavigationItems[role];
  const overviewPath = items[0].href;

  return (
    <>
      <details className="dashboard-mobile-nav md:hidden">
        <summary
          aria-label="Toggle dashboard navigation"
          className="dashboard-mobile-nav-summary"
        >
          <span className="inline-flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-9 place-items-center rounded-xl bg-accent text-base font-black text-brand-primary"
            >
              F
            </span>
            <span className="text-lg font-semibold tracking-tight text-foreground">
              Fundora
            </span>
          </span>
          <span className="ml-auto inline-flex items-center gap-2 text-sm font-semibold text-muted">
            Menu
            <svg
              aria-hidden="true"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="m7 10 5 5 5-5" />
            </svg>
          </span>
        </summary>
        <div className="dashboard-mobile-nav-panel">
          <p className="mb-3 px-3 text-xs font-bold uppercase tracking-[0.16em] text-muted">
            {roleLabel} workspace
          </p>
          <nav aria-label={`${roleLabel} navigation`}>
            <NavigationLinks
              activeItem={activeItem}
              compact={false}
              countUnavailable={countUnavailable}
              items={items}
              overdueAlertCount={overdueAlertCount}
            />
          </nav>
        </div>
      </details>

      <aside className="dashboard-sidebar">
        <Link
          aria-label="Fundora home"
          className="dashboard-sidebar-brand"
          href={overviewPath}
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-lg font-black text-brand-primary">
            F
          </span>
          <span className="hidden min-w-0 lg:block">
            <span className="block text-lg font-semibold leading-5 tracking-tight text-white">
              Fundora
            </span>
            <span className="mt-1 block text-xs text-white/60">
              Grant management
            </span>
          </span>
        </Link>

        <div className="mb-3 mt-9 hidden px-3 text-[11px] font-bold uppercase tracking-[0.16em] text-white/45 lg:block">
          {roleLabel} workspace
        </div>
        <nav aria-label={`${roleLabel} navigation`} className="mt-7 lg:mt-0">
          <NavigationLinks
            activeItem={activeItem}
            compact
            countUnavailable={countUnavailable}
            items={items}
            overdueAlertCount={overdueAlertCount}
          />
        </nav>
        <div className="mt-auto hidden border-t border-white/10 px-3 pt-5 text-xs leading-5 text-white/50 lg:block">
          A thoughtful workspace for grant programs.
        </div>
      </aside>
    </>
  );
}

export function DashboardNavigation(props: DashboardNavigationProps) {
  const { alerts, loadError } = useProgramOfficerOverdueAlerts();

  return (
    <DashboardNavigationView
      {...props}
      countUnavailable={alerts === null && loadError !== ""}
      overdueAlertCount={alerts?.length ?? null}
    />
  );
}
