import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { ProgramOfficerFundingRoundManager } from "@/app/_components/program-officer-funding-round-manager";
import { requirePageRole } from "@/lib/auth/page-auth";
import { fundingRoundService } from "@/lib/funding-rounds/runtime";

export default function FundingRoundsPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background p-6">
          <p className="text-sm font-medium text-muted">
            Loading funding rounds…
          </p>
        </main>
      }
    >
      <FundingRoundsContent />
    </Suspense>
  );
}

async function FundingRoundsContent() {
  const user = await requirePageRole(UserRole.PROGRAM_OFFICER);
  const fundingRounds = await fundingRoundService.list();

  return (
    <DashboardShell activeItem="funding-rounds" user={user}>
      <div className="space-y-6">
        <section>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Funding rounds
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Manage program rounds and choose whether applicant and reviewer identities are masked from reviewers.
          </p>
        </section>
        <ProgramOfficerFundingRoundManager initialRounds={fundingRounds} />
      </div>
    </DashboardShell>
  );
}
