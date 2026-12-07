import { Suspense, type ReactNode } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { requirePageRole } from "@/lib/auth/page-auth";
import ApplicationsLoading from "./loading";

export default function ApplicationsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<ApplicationsLoading />}>
      <AuthenticatedApplicationsLayout>
        {children}
      </AuthenticatedApplicationsLayout>
    </Suspense>
  );
}

async function AuthenticatedApplicationsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requirePageRole(UserRole.PROGRAM_OFFICER);
  return (
    <DashboardShell activeItem="applications" user={user}>
      {children}
    </DashboardShell>
  );
}
