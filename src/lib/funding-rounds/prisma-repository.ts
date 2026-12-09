import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  FundingRoundRecord,
  FundingRoundRepository,
} from "./service";
import type { FundingRoundInput } from "./validation";

const fundingRoundSelect = {
  id: true,
  name: true,
  blindReviewEnabled: true,
  createdAt: true,
} satisfies Prisma.FundingRoundSelect;

type DatabaseFundingRound = Prisma.FundingRoundGetPayload<{
  select: typeof fundingRoundSelect;
}>;

function toFundingRoundRecord(
  round: DatabaseFundingRound,
): FundingRoundRecord {
  return {
    id: round.id,
    name: round.name,
    blindReviewEnabled: round.blindReviewEnabled,
    createdAt: round.createdAt.toISOString(),
  };
}

export const fundingRoundRepository: FundingRoundRepository = {
  async list() {
    const rounds = await prisma.fundingRound.findMany({
      orderBy: { name: "asc" },
      select: fundingRoundSelect,
    });
    return rounds.map(toFundingRoundRecord);
  },

  async create(input: FundingRoundInput) {
    const round = await prisma.fundingRound.create({
      data: input,
      select: fundingRoundSelect,
    });
    return toFundingRoundRecord(round);
  },

  async update(id: string, input: FundingRoundInput) {
    const round = await prisma.fundingRound.updateMany({
      where: { id },
      data: input,
    });
    if (round.count === 0) {
      return null;
    }

    const updated = await prisma.fundingRound.findUnique({
      where: { id },
      select: fundingRoundSelect,
    });
    return updated ? toFundingRoundRecord(updated) : null;
  },
};
