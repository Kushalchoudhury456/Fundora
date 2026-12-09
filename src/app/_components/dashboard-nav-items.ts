import { UserRole } from "@/generated/prisma/enums";

export type DashboardNavigationKey =
  | "overview"
  | "applications"
  | "funding-rounds"
  | "overdue-alerts"
  | "analytics"
  | "my-assignments"
  | "completed-reviews";

export type DashboardNavigationIcon =
  | "overview"
  | "applications"
  | "rounds"
  | "assignments"
  | "analytics";

export type DashboardNavigationItem = {
  key: DashboardNavigationKey;
  label: string;
  icon: DashboardNavigationIcon;
  href: string;
};

export const dashboardNavigationItems: Record<
  UserRole,
  readonly DashboardNavigationItem[]
> = {
  [UserRole.PROGRAM_OFFICER]: [
    {
      key: "overview",
      label: "Overview",
      icon: "overview",
      href: "/program-officer",
    },
    {
      key: "applications",
      label: "Applications",
      icon: "applications",
      href: "/program-officer/applications",
    },
    {
      key: "funding-rounds",
      label: "Funding rounds",
      icon: "rounds",
      href: "/program-officer/funding-rounds",
    },
    {
      key: "overdue-alerts",
      label: "Overdue alerts",
      icon: "assignments",
      href: "/program-officer/overdue-alerts",
    },
    {
      key: "analytics",
      label: "Analytics",
      icon: "analytics",
      href: "/program-officer/analytics",
    },
  ],
  [UserRole.REVIEWER]: [
    {
      key: "overview",
      label: "Overview",
      icon: "overview",
      href: "/reviewer",
    },
    {
      key: "my-assignments",
      label: "My Assignments",
      icon: "assignments",
      href: "/reviewer/assignments",
    },
    {
      key: "completed-reviews",
      label: "Completed Reviews",
      icon: "applications",
      href: "/reviewer/completed-reviews",
    },
  ],
};

export function getDashboardRoleLabel(role: UserRole): string {
  switch (role) {
    case UserRole.PROGRAM_OFFICER:
      return "Program Officer";
    case UserRole.REVIEWER:
      return "Reviewer";
  }

  throw new Error("Unsupported user role.");
}

export function getDashboardNavigationLabel(
  role: UserRole,
  key: DashboardNavigationKey,
): string {
  const item = dashboardNavigationItems[role].find(
    (navigationItem) => navigationItem.key === key,
  );
  if (!item) {
    throw new Error("Unsupported dashboard navigation item.");
  }

  return item.label;
}
