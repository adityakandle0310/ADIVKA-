import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password-hashing.js";

describe("password hashing", () => {
  it("stores a salted Argon2id hash and verifies the password", async () => {
    const hash = await hashPassword("a-long-test-password");

    expect(hash).toMatch(/^\$argon2id\$v=19\$/);
    await expect(verifyPassword("a-long-test-password", hash)).resolves.toBe(true);
    await expect(verifyPassword("a-different-password", hash)).resolves.toBe(false);
  });

  it("rejects malformed hashes without attempting verification", async () => {
    await expect(verifyPassword("any-password", "not-a-password-hash")).resolves.toBe(false);
  });
});
