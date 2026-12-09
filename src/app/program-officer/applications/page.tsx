import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { GrantApplicationList } from "@/app/_components/grant-application-list";
import { ProgramOfficerBulkAssignmentPanel } from "@/app/_components/program-officer-bulk-assignment-panel";
import { ProgramOfficerCompletedReviewExport } from "@/app/_components/program-officer-completed-review-export";
import { assignmentService } from "@/lib/assignments/runtime";
import { MAX_ACTIVE_REVIEWER_ASSIGNMENTS } from "@/lib/assignments/service";
import { requirePageRole } from "@/lib/auth/page-auth";
import { applicationService } from "@/lib/grant-applications/runtime";
import {
  InputValidationError,
  parseApplicationListQuery,
  type ApplicationListQuery,
} from "@/lib/grant-applications/validation";
import ApplicationsLoading from "./loading";

type SearchParams = Record<string, string | string[] | undefined>;

function toURLSearchParams(values: SearchParams): URLSearchParams {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") {
      searchParams.append(key, value);
    } else if (Array.isArray(value)) {
      for (const entry of value) {
        searchParams.append(key, entry);
      }
    }
  }
  return searchParams;
}

function defaultQuery(): ApplicationListQuery {
  return parseApplicationListQuery(new URLSearchParams());
}

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ApplicationsLoading />}>
      <ApplicationsPageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ApplicationsPageContent({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requirePageRole(UserRole.PROGRAM_OFFICER);
  let query = defaultQuery();
  let filterError: string | undefined;

  try {
    query = parseApplicationListQuery(
      toURLSearchParams(await searchParams),
    );
  } catch (error) {
    if (!(error instanceof InputValidationError)) {
      throw error;
    }
    filterError = "Some filters are invalid.";
  }

  const showBulkPanel = query.view !== "archived";
  const [result, fundingRounds, reviewerOptions] = await Promise.all([
    applicationService.listApplications(user.id, query),
    applicationService.listFundingRounds(),
    showBulkPanel ? assignmentService.listReviewerOptions(user.id) : null,
  ]);

  const minimumDueDate = new Date();
  minimumDueDate.setUTCDate(minimumDueDate.getUTCDate() + 1);

  return (
    <GrantApplicationList
      bulkAssignmentPanel={
        reviewerOptions ? (
          <ProgramOfficerBulkAssignmentPanel
            fundingRounds={fundingRounds}
            maxActiveAssignments={MAX_ACTIVE_REVIEWER_ASSIGNMENTS}
            minimumDueDate={minimumDueDate.toISOString().slice(0, 10)}
            reviewers={reviewerOptions}
          />
        ) : undefined
      }
      filterError={filterError}
      exportPanel={
        <ProgramOfficerCompletedReviewExport fundingRounds={fundingRounds} />
      }
      fundingRounds={fundingRounds}
      currentProgramOfficer={{
        id: user.id,
        displayName: user.displayName,
      }}
      query={query}
      result={result}
    />
  );
}
