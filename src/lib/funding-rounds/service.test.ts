import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createFundingRoundService,
  DuplicateFundingRoundNameError,
  type FundingRoundRecord,
} from "./service";

const record: FundingRoundRecord = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "2027 Community Grants",
  blindReviewEnabled: false,
  createdAt: "2027-01-01T00:00:00.000Z",
};

test("persists the selected blind-review setting on create and update", async () => {
  let saved = record;
  const service = createFundingRoundService({
    async list() {
      return [saved];
    },
    async create(input) {
      saved = { ...record, ...input };
      return saved;
    },
    async update(_id, input) {
      saved = { ...saved, ...input };
      return saved;
    },
  });

  assert.equal(
    (await service.create({ name: record.name, blindReviewEnabled: false }))
      .blindReviewEnabled,
    false,
  );
  assert.equal(
    (
      await service.update(record.id, {
        name: record.name,
        blindReviewEnabled: true,
      })
    )?.blindReviewEnabled,
    true,
  );
  assert.equal((await service.list())[0]?.blindReviewEnabled, true);
});

test("maps database unique-name violations and preserves other failures", async () => {
  const duplicateService = createFundingRoundService({
    async list() {
      return [];
    },
    async create() {
      throw { code: "P2002" };
    },
    async update() {
      throw { code: "P2002" };
    },
  });
  await assert.rejects(
    duplicateService.create({ name: record.name, blindReviewEnabled: false }),
    DuplicateFundingRoundNameError,
  );
  await assert.rejects(
    duplicateService.update(record.id, {
      name: record.name,
      blindReviewEnabled: true,
    }),
    DuplicateFundingRoundNameError,
  );

  const failure = new Error("database unavailable");
  const failingService = createFundingRoundService({
    async list() {
      throw failure;
    },
    async create() {
      throw failure;
    },
    async update() {
      throw failure;
    },
  });
  await assert.rejects(failingService.list(), failure);
});
