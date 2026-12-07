import { Suspense } from "react";
import Link from "next/link";
import { UserRole } from "@/generated/prisma/enums";
import { GrantApplicationForm } from "@/app/_components/grant-application-form";
import { requirePageRole } from "@/lib/auth/page-auth";
import { applicationService } from "@/lib/grant-applications/runtime";
import ApplicationsLoading from "../loading";

export default function NewApplicationPage() {
  return (
    <Suspense fallback={<ApplicationsLoading />}>
      <NewApplicationPageContent />
    </Suspense>
  );
}

async function NewApplicationPageContent() {
  await requirePageRole(UserRole.PROGRAM_OFFICER);
  const fundingRounds = await applicationService.listFundingRounds();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          className="text-sm font-semibold text-brand-primary underline-offset-4 hover:underline"
          href="/program-officer/applications"
        >
          ← All applications
        </Link>
        <p className="mt-5 text-sm font-semibold text-brand-primary">
          Application intake
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Create an application
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Add the applicant and funding details. Your account will be recorded
          as the application owner.
        </p>
      </div>
      <GrantApplicationForm
        cancelHref="/program-officer/applications"
        fundingRounds={fundingRounds}
        mode="create"
      />
    </div>
  );
}
