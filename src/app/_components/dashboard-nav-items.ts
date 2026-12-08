import { UserRole } from "@/generated/prisma/enums";

export type DashboardNavigationKey =
  | "overview"
  | "applications"
  | "reviewers"
  | "assignments"
  | "analytics"
  | "my-assignments"
  | "completed-reviews"
  | "profile";

export type DashboardNavigationIcon =
  | "overview"
  | "applications"
  | "reviewers"
  | "assignments"
  | "analytics"
  | "profile";

export type DashboardNavigationItem = {
  key: DashboardNavigationKey;
  label: string;
  icon: DashboardNavigationIcon;
  href?: string;
  comingSoon?: true;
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
      key: "reviewers",
      label: "Reviewers",
      icon: "reviewers",
      comingSoon: true,
    },
    {
      key: "assignments",
      label: "Assignments",
      icon: "assignments",
      comingSoon: true,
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
    {
      key: "profile",
      label: "Profile",
      icon: "profile",
      comingSoon: true,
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
