import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { GrantApplicationList } from "@/app/_components/grant-application-list";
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

  const [result, fundingRounds] = await Promise.all([
    applicationService.listApplications(user.id, query),
    applicationService.listFundingRounds(),
  ]);

  return (
    <GrantApplicationList
      filterError={filterError}
      fundingRounds={fundingRounds}
      query={query}
      result={result}
    />
  );
}
