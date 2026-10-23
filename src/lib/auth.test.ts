import { describe, it, expect } from "vitest";
import bcrypt from "bcryptjs";
import {
  hashPassword,
  comparePassword,
  needsRehash,
  validatePasswordStrength,
  generateRandomPassword,
} from "./auth";


describe("hashPassword / comparePassword", () => {
  it("hashes a password and verifies it round-trips", async () => {
    const hash = await hashPassword("student123");
    expect(hash).not.toBe("student123");
    expect(await comparePassword("student123", hash)).toBe(true);
  });

  it("rejects the wrong password against a valid hash", async () => {
    const hash = await hashPassword("student123");
    expect(await comparePassword("wrong-password", hash)).toBe(false);
  });

  it("flags hashes made with fewer than 12 rounds for re-hashing", async () => {
    expect(needsRehash(await bcrypt.hash("x", 10))).toBe(true);
    expect(needsRehash(await hashPassword("x"))).toBe(false);
  });
});

describe("validatePasswordStrength", () => {
  it("accepts a 10+ char password containing a letter and a number", () => {
    expect(validatePasswordStrength("mango7river")).toBeNull();
  });

  it("rejects passwords under 10 characters", () => {
    expect(validatePasswordStrength("mango7riv")).toMatch(/at least 10/);
  });

  it("rejects passwords with no digit", () => {
    expect(validatePasswordStrength("mangoriverbank")).toMatch(/number/);
  });

  it("rejects passwords with no letter", () => {
    expect(validatePasswordStrength("1234567890")).toMatch(/letter/);
  });
});

describe("generateRandomPassword", () => {
  it("generates a password of the requested length", () => {
    expect(generateRandomPassword(14)).toHaveLength(14);
  });

  it("defaults to length 12, includes a letter and a digit, and passes the password rules", () => {
    for (let i = 0; i < 20; i++) {
      const pwd = generateRandomPassword();
      expect(pwd).toHaveLength(12);
      expect(pwd).toMatch(/[A-Za-z]/);
      expect(pwd).toMatch(/[0-9]/);
      expect(validatePasswordStrength(pwd)).toBeNull();
    }
  });

  it("avoids visually ambiguous characters (0, O, 1, l, I)", () => {
    for (let i = 0; i < 30; i++) {
      const pwd = generateRandomPassword(20);
      expect(pwd).not.toMatch(/[01IOlo]/);
    }
  });
});
