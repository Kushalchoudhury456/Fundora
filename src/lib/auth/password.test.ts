import assert from "node:assert/strict";
import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { test } from "node:test";
import { verifyPassword } from "./password";

const KEY_LENGTH = 64;

function createHash(password: string): Promise<string> {
  const salt = randomBytes(16);

  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      KEY_LENGTH,
      {
        N: 32_768,
        r: 8,
        p: 1,
        maxmem: 64 * 1024 * 1024,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(
          [
            "scrypt",
            32_768,
            8,
            1,
            salt.toString("base64url"),
            derivedKey.toString("base64url"),
          ].join("$"),
        );
      },
    );
  });
}

test("accepts the correct password for the seed scrypt format", async () => {
  const hash = await createHash("FundoraDemo!2026-Review");

  assert.equal(await verifyPassword("FundoraDemo!2026-Review", hash), true);
});

test("rejects an incorrect password", async () => {
  const hash = await createHash("correct-password");

  assert.equal(await verifyPassword("incorrect-password", hash), false);
});

test("safely rejects malformed and unexpected hashes", async () => {
  const malformedHashes: unknown[] = [
    null,
    42,
    "",
    "argon2$32768$8$1$abc$def",
    "scrypt$16384$8$1$abc$def",
    "scrypt$32768$8$1$abc$def$extra",
    "scrypt$32768$8$1$not_base64url!$not_base64url!",
    "scrypt$32768$8$1$AQ$AQ",
  ];

  for (const hash of malformedHashes) {
    assert.equal(await verifyPassword("password", hash), false);
  }
});
