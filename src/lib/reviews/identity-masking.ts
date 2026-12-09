export type ApplicantIdentity = {
  organizationName?: string | null;
  contactName?: string | null;
  contactEmail?: string | null;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function formatApplicationReference(applicationId: string): string {
  return `APP-${applicationId.toUpperCase()}`;
}

export function redactIdentityText(
  text: string,
  identities: Array<string | null | undefined>,
): string {
  const knownValues = [...new Set(
    identities
      .filter((value): value is string => Boolean(value?.trim()))
      .map((value) => value.trim()),
  )].sort((left, right) => right.length - left.length);

  return knownValues.reduce(
    (result, value) =>
      result.replace(new RegExp(escapeRegExp(value), "gi"), "[redacted]"),
    text,
  );
}

export function redactApplicantIdentity(
  text: string,
  applicant: ApplicantIdentity,
  author?: { displayName?: string | null; email?: string | null },
): string {
  return redactIdentityText(text, [
    applicant.organizationName,
    applicant.contactName,
    applicant.contactEmail,
    author?.displayName,
    author?.email,
  ]);
}

export function redactReviewerVisibleText(
  text: string,
  applicant: ApplicantIdentity,
  author: { displayName?: string | null; email?: string | null },
  blindReviewEnabled: boolean,
): string {
  const redactedKnownValues = redactIdentityText(
    text,
    blindReviewEnabled
      ? [
          applicant.organizationName,
          applicant.contactName,
          applicant.contactEmail,
          author.displayName,
          author.email,
        ]
      : [author.displayName, author.email],
  );

  return blindReviewEnabled
    ? redactedKnownValues.replace(
        /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
        "[redacted]",
      )
    : redactedKnownValues;
}
