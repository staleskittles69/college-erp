// Passwords: hashing, checking and generating. Login tokens are in ./jwt.ts.
import bcrypt from "bcryptjs";
import crypto from "crypto";

const BCRYPT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function comparePassword(
  password: string,
  hashed: string
): Promise<boolean> {
  return bcrypt.compare(password, hashed);
}

// True when a stored hash was made with fewer rounds than we use now, so it should be
// re-hashed the next time we have the plain password (i.e. on a successful login).
export function needsRehash(hashed: string): boolean {
  try {
    return bcrypt.getRounds(hashed) < BCRYPT_ROUNDS;
  } catch {
    return true;
  }
}

let dummyHash: Promise<string> | null = null;

// Run a real bcrypt compare even when the account doesn't exist, so the response
// takes the same time and can't be used to discover which roll numbers/emails exist.
export async function compareAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword(crypto.randomBytes(16).toString("hex"));
  await bcrypt.compare(password, await dummyHash);
  return false;
}

export { validatePasswordStrength } from "./passwordRules";

const PASSWORD_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
const PASSWORD_DIGITS = "23456789";
const PASSWORD_ALL = PASSWORD_LETTERS + PASSWORD_DIGITS;

export function generateRandomPassword(length = 12): string {
  const pick = (charset: string) => charset[crypto.randomInt(charset.length)];
  const chars = [pick(PASSWORD_LETTERS), pick(PASSWORD_DIGITS)];
  for (let i = chars.length; i < length; i++) chars.push(pick(PASSWORD_ALL));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
