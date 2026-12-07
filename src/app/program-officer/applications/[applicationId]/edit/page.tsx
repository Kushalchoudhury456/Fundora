import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { UserRole } from "@/generated/prisma/enums";
import {
  GrantApplicationForm,
  type ApplicationFormValues,
} from "@/app/_components/grant-application-form";
import { requirePageRole } from "@/lib/auth/page-auth";
import { applicationService } from "@/lib/grant-applications/runtime";
import { isApplicationId } from "@/lib/grant-applications/validation";
import ApplicationsLoading from "../../loading";

export default function EditApplicationPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  return (
    <Suspense fallback={<ApplicationsLoading />}>
      <EditApplicationPageContent params={params} />
    </Suspense>
  );
}

async function EditApplicationPageContent({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const user = await requirePageRole(UserRole.PROGRAM_OFFICER);
  const { applicationId } = await params;
  if (!isApplicationId(applicationId)) {
    notFound();
  }

  const [application, fundingRounds] = await Promise.all([
    applicationService.getApplication(user.id, applicationId),
    applicationService.listFundingRounds(),
  ]);
  if (!application) {
    notFound();
  }

  const initialValues: ApplicationFormValues = {
    organizationName: application.organizationName,
    contactEmail: application.contactEmail,
    amountRequested: application.amountRequested,
    submissionDate: application.submissionDate,
    fundingRoundId: application.fundingRoundId,
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          className="text-sm font-semibold text-brand-primary underline-offset-4 hover:underline"
          href={`/program-officer/applications/${encodeURIComponent(application.id)}`}
        >
          ← Application details
        </Link>
        <p className="mt-5 text-sm font-semibold text-brand-primary">
          Update application
        </p>
        <h2 className="mt-1 break-words text-2xl font-semibold tracking-tight sm:text-3xl">
          {application.organizationName}
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Update the application details. The current workflow status and review
          history will not be changed.
        </p>
      </div>
      <GrantApplicationForm
        applicationId={application.id}
        cancelHref={`/program-officer/applications/${encodeURIComponent(application.id)}`}
        fundingRounds={fundingRounds}
        initialValues={initialValues}
        mode="edit"
      />
    </div>
  );
}
