import { NextRequest, NextResponse } from "next/server";
import LoginAttempt from "@/models/LoginAttempt";

// Three counters of failed logins, each over a 15-minute window:
//  - ip:          stops one computer spraying a common password across many accounts
//  - account:     stops many computers slowly guessing one account's password
//  - ip+account:  trips first, so a single attacker gets blocked long before they could
//                 lock the real owner out (the account counter stops counting once they're blocked)
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export const LOGIN_LIMITS = {
  ip: 20,
  account: 10,
  ipAccount: 5,
} as const;

export type BucketName = keyof typeof LOGIN_LIMITS;

export interface Bucket {
  name: BucketName;
  key: string;
}

export function loginBuckets(ip: string, identifier: string): Bucket[] {
  return [
    { name: "ip", key: `ip:${ip}` },
    { name: "account", key: `acct:${identifier}` },
    { name: "ipAccount", key: `ipacct:${ip}|${identifier}` },
  ];
}

interface CounterDoc {
  key: string;
  count: number;
  expiresAt: Date;
}

/**
 * Given the stored counters, returns how many ms until the caller may try again,
 * or 0 if no limit is hit. Pure — exported for tests.
 */
export function retryAfterMs(buckets: Bucket[], docs: CounterDoc[], now: number): number {
  let wait = 0;
  for (const bucket of buckets) {
    const doc = docs.find((d) => d.key === bucket.key);
    if (!doc || doc.expiresAt.getTime() <= now) continue;
    if (doc.count >= LOGIN_LIMITS[bucket.name]) {
      wait = Math.max(wait, doc.expiresAt.getTime() - now);
    }
  }
  return wait;
}

export function clientIp(request: NextRequest): string {
  // request.ip is set by Vercel. x-forwarded-for is the fallback (Vercel overwrites it
  // with the real client address, so it can't be spoofed there).
  const fromPlatform = (request as NextRequest & { ip?: string }).ip;
  if (fromPlatform) return fromPlatform;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

// Callers must have already run connectDB().
export async function checkLoginRateLimit(buckets: Bucket[]): Promise<number> {
  const docs = await LoginAttempt.find({ key: { $in: buckets.map((b) => b.key) } }).lean<CounterDoc[]>();
  return retryAfterMs(buckets, docs, Date.now());
}

async function increment(key: string): Promise<void> {
  const now = new Date();
  // MongoDB's TTL cleanup runs about once a minute, so an expired counter can still be
  // sitting there — clear it so this failure starts a fresh window.
  await LoginAttempt.deleteOne({ key, expiresAt: { $lte: now } });
  try {
    await LoginAttempt.updateOne(
      { key },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + LOGIN_WINDOW_MS) } },
      { upsert: true }
    );
  } catch (error) {
    // Two failures racing to create the same counter: one wins, retry as a plain increment.
    if ((error as { code?: number }).code === 11000) {
      await LoginAttempt.updateOne({ key }, { $inc: { count: 1 } });
    } else {
      throw error;
    }
  }
}

export async function recordLoginFailure(buckets: Bucket[]): Promise<void> {
  await Promise.all(buckets.map((bucket) => increment(bucket.key)));
}

// After a correct password, forget this account's failures. The per-IP counter is kept,
// otherwise an attacker could reset it by logging into their own account between guesses.
export async function clearLoginFailures(buckets: Bucket[]): Promise<void> {
  const keys = buckets.filter((b) => b.name !== "ip").map((b) => b.key);
  await LoginAttempt.deleteMany({ key: { $in: keys } });
}

// Per-user caps on the write endpoints someone could spam (chat, posts, uploads, requests).
// Fixed window: the first hit starts the clock, and the counter resets when it expires.
// "write" applies to every POST/PUT/PATCH/DELETE (see server/http/route.ts) and is only there to stop a
// runaway script; the named ones are stricter caps for specific endpoints.
export const WRITE_LIMITS = {
  write: { limit: 120, windowMs: 60 * 1000 },
  chat: { limit: 30, windowMs: 60 * 1000 },
  upload: { limit: 20, windowMs: 60 * 1000 },
  request: { limit: 10, windowMs: 10 * 60 * 1000 },
} as const;

export type WriteLimitName = keyof typeof WRITE_LIMITS;

/** Pure: how many ms until a counter at `count` hits may try again, or 0 if it is still allowed. */
export function writeRetryAfterMs(count: number, limit: number, expiresAt: Date, now: number): number {
  if (count <= limit) return 0;
  return Math.max(0, expiresAt.getTime() - now);
}

// Callers must have already run connectDB(). Counts this call, then returns ms to wait (0 = allowed).
export async function hitWriteLimit(name: WriteLimitName, userId: string): Promise<number> {
  const { limit, windowMs } = WRITE_LIMITS[name];
  const key = `w:${name}:${userId}`;
  const now = Date.now();
  // Same lazy cleanup as increment(): the TTL sweep is only about once a minute.
  await LoginAttempt.deleteOne({ key, expiresAt: { $lte: new Date(now) } });

  const hit = () =>
    LoginAttempt.findOneAndUpdate(
      { key },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now + windowMs) } },
      { upsert: true, new: true }
    ).lean<CounterDoc>();

  let doc: CounterDoc | null;
  try {
    doc = await hit();
  } catch (error) {
    // Two requests racing to create the same counter: the loser retries as a plain increment.
    if ((error as { code?: number }).code !== 11000) throw error;
    doc = await hit();
  }
  return doc ? writeRetryAfterMs(doc.count, limit, doc.expiresAt, now) : 0;
}

/** Returns a 429 response if the user is over the limit, otherwise null. Fails open if the counter errors. */
export async function limitWrites(name: WriteLimitName, userId: string): Promise<NextResponse | null> {
  try {
    const waitMs = await hitWriteLimit(name, userId);
    if (waitMs <= 0) return null;
    const seconds = Math.ceil(waitMs / 1000);
    return NextResponse.json(
      { error: `You're doing that too quickly. Try again in ${seconds} second${seconds === 1 ? "" : "s"}.` },
      { status: 429, headers: { "Retry-After": String(seconds) } }
    );
  } catch (error) {
    console.error("limitWrites failed:", error);
    return null;
  }
}
