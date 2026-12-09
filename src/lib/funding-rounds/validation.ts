const FUNDING_ROUND_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FUNDING_ROUND_NAME_MAX_LENGTH = 120;
const FUNDING_ROUND_FIELDS = ["name", "blindReviewEnabled"] as const;

export type FundingRoundInput = {
  name: string;
  blindReviewEnabled: boolean;
};

export class FundingRoundValidationError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
    super("The funding round request is invalid.");
    this.name = "FundingRoundValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isFundingRoundId(value: string): boolean {
  return FUNDING_ROUND_ID_PATTERN.test(value);
}

export function parseFundingRoundInput(value: unknown): FundingRoundInput {
  if (!isRecord(value)) {
    throw new FundingRoundValidationError({
      form: "Enter funding round details.",
    });
  }

  const errors: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    if (!FUNDING_ROUND_FIELDS.includes(key as (typeof FUNDING_ROUND_FIELDS)[number])) {
      errors[key] = "This field is not accepted.";
    }
  }

  const name =
    typeof value.name === "string"
      ? value.name.trim().replace(/\s+/g, " ")
      : "";
  if (!name) {
    errors.name = "Enter a funding round name.";
  } else if (name.length > FUNDING_ROUND_NAME_MAX_LENGTH) {
    errors.name = `Use ${FUNDING_ROUND_NAME_MAX_LENGTH} characters or fewer.`;
  }

  const blindReviewEnabled =
    typeof value.blindReviewEnabled === "boolean"
      ? value.blindReviewEnabled
      : undefined;
  if (blindReviewEnabled === undefined) {
    errors.blindReviewEnabled = "Choose whether blind review is enabled.";
  }

  if (Object.keys(errors).length > 0 || blindReviewEnabled === undefined) {
    throw new FundingRoundValidationError(errors);
  }

  return {
    name,
    blindReviewEnabled,
  };
}
