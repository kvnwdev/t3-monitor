import { describe, expect, it } from "vitest";
import { decryptCredential, encryptCredential } from "../src/security/encryption";

describe("credential encryption", () => {
  it("round trips credentials and rejects changed secrets", () => {
    const encrypted = encryptCredential("secret-a", "t3-token");

    expect(encrypted).not.toContain("t3-token");
    expect(decryptCredential("secret-a", encrypted)).toBe("t3-token");
    expect(() => decryptCredential("secret-b", encrypted)).toThrow();
  });
});
