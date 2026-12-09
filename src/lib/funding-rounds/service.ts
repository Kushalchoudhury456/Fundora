import type { FundingRoundInput } from "./validation";

export type FundingRoundRecord = {
  id: string;
  name: string;
  blindReviewEnabled: boolean;
  createdAt: string;
};

export interface FundingRoundRepository {
  list(): Promise<FundingRoundRecord[]>;
  create(input: FundingRoundInput): Promise<FundingRoundRecord>;
  update(
    id: string,
    input: FundingRoundInput,
  ): Promise<FundingRoundRecord | null>;
}

export class DuplicateFundingRoundNameError extends Error {
  constructor() {
    super("A funding round with this name already exists.");
    this.name = "DuplicateFundingRoundNameError";
  }
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export function createFundingRoundService(
  repository: FundingRoundRepository,
) {
  return {
    list(): Promise<FundingRoundRecord[]> {
      return repository.list();
    },

    async create(input: FundingRoundInput): Promise<FundingRoundRecord> {
      try {
        return await repository.create(input);
      } catch (error) {
        if (isUniqueConstraintViolation(error)) {
          throw new DuplicateFundingRoundNameError();
        }
        throw error;
      }
    },

    async update(
      id: string,
      input: FundingRoundInput,
    ): Promise<FundingRoundRecord | null> {
      try {
        return await repository.update(id, input);
      } catch (error) {
        if (isUniqueConstraintViolation(error)) {
          throw new DuplicateFundingRoundNameError();
        }
        throw error;
      }
    },
  };
}
