import Link from "next/link";
import type { UserRole } from "@/generated/prisma/enums";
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
  reviewers: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.8" />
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
  profile: (
    <>
      <circle cx="12" cy="8" r="3.25" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
};

function NavigationLinks({
  items,
  activeItem,
  compact,
}: {
  items: readonly DashboardNavigationItem[];
  activeItem: DashboardNavigationKey;
  compact: boolean;
}) {
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const labelClass = compact ? "sr-only lg:not-sr-only" : "";
        const statusClass = compact ? "sr-only lg:not-sr-only" : "";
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
        const label = <span className={labelClass}>{item.label}</span>;

        return (
          <li key={item.key}>
            {item.href ? (
              <Link
                aria-current={item.key === activeItem ? "page" : undefined}
                className="dashboard-nav-link"
                href={item.href}
                title={compact ? item.label : undefined}
              >
                {icon}
                {label}
              </Link>
            ) : (
              <div
                aria-disabled="true"
                className="dashboard-nav-disabled"
                title={compact ? `${item.label} — Coming soon` : undefined}
              >
                {icon}
                {label}
                {item.comingSoon ? (
                  <span className={`dashboard-nav-status ${statusClass}`}>
                    Coming soon
                  </span>
                ) : null}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function DashboardNavigation({
  role,
  activeItem,
}: DashboardNavigationProps) {
  const roleLabel = getDashboardRoleLabel(role);
  const items = dashboardNavigationItems[role];
  const overviewPath = items[0].href ?? "/";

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
              items={items}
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
            items={items}
          />
        </nav>
        <div className="mt-auto hidden border-t border-white/10 px-3 pt-5 text-xs leading-5 text-white/50 lg:block">
          A thoughtful workspace for grant programs.
        </div>
      </aside>
    </>
  );
}
