import { afterEach, describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { LOGIN_LIMITS, UNKNOWN_IP, clientIp, loginBuckets, retryAfterMs, writeRetryAfterMs } from "./rateLimit";

const NOW = 1_000_000_000_000;
const ACCOUNT = "25cse00001@college.edu";
const buckets = loginBuckets("1.2.3.4", ACCOUNT);

function doc(key: string, count: number, msLeft: number) {
  return { key, count, expiresAt: new Date(NOW + msLeft) };
}

describe("retryAfterMs", () => {
  it("allows a login when there are no failures", () => {
    expect(retryAfterMs(buckets, [], NOW)).toBe(0);
  });

  it("allows a login while every counter is under its limit", () => {
    const docs = [
      doc("ip:1.2.3.4", LOGIN_LIMITS.ip - 1, 60_000),
      doc(`acct:${ACCOUNT}`, LOGIN_LIMITS.account - 1, 60_000),
      doc(`ipacct:1.2.3.4|${ACCOUNT}`, LOGIN_LIMITS.ipAccount - 1, 60_000),
    ];
    expect(retryAfterMs(buckets, docs, NOW)).toBe(0);
  });

  it("blocks once the ip+account counter hits its limit", () => {
    const docs = [doc(`ipacct:1.2.3.4|${ACCOUNT}`, LOGIN_LIMITS.ipAccount, 90_000)];
    expect(retryAfterMs(buckets, docs, NOW)).toBe(90_000);
  });

  it("blocks a password-spraying IP even on an account it has not tried yet", () => {
    const docs = [doc("ip:1.2.3.4", LOGIN_LIMITS.ip, 30_000)];
    const otherAccount = loginBuckets("1.2.3.4", "25cse00002@college.edu");
    expect(retryAfterMs(otherAccount, docs, NOW)).toBe(30_000);
  });

  it("does not block the real owner on another IP after one attacker IP is blocked", () => {
    const docs = [
      doc(`ipacct:1.2.3.4|${ACCOUNT}`, LOGIN_LIMITS.ipAccount, 90_000),
      doc(`acct:${ACCOUNT}`, LOGIN_LIMITS.ipAccount, 90_000),
    ];
    const fromHome = loginBuckets("9.9.9.9", ACCOUNT);
    expect(retryAfterMs(fromHome, docs, NOW)).toBe(0);
  });

  it("returns the longest wait when several limits are hit", () => {
    const docs = [doc("ip:1.2.3.4", LOGIN_LIMITS.ip, 10_000), doc(`acct:${ACCOUNT}`, LOGIN_LIMITS.account, 50_000)];
    expect(retryAfterMs(buckets, docs, NOW)).toBe(50_000);
  });

  it("ignores counters whose window has already ended", () => {
    const docs = [doc("ip:1.2.3.4", LOGIN_LIMITS.ip + 5, -1)];
    expect(retryAfterMs(buckets, docs, NOW)).toBe(0);
  });
});

describe("loginBuckets", () => {
  it("uses only the per-account limit when the address is unknown, so visitors don't share one counter", () => {
    expect(loginBuckets(UNKNOWN_IP, ACCOUNT)).toEqual([{ name: "account", key: `acct:${ACCOUNT}` }]);
  });
});

describe("clientIp", () => {
  const request = (forwardedFor?: string) =>
    new NextRequest("http://localhost/api/auth/login", { headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {} });

  afterEach(() => vi.unstubAllEnvs());

  it("takes the address the proxy added, not what the browser claimed", () => {
    vi.stubEnv("VERCEL", "");
    expect(clientIp(request("6.6.6.6, 1.2.3.4"))).toBe("1.2.3.4");
    expect(clientIp(request("1.2.3.4"))).toBe("1.2.3.4");
  });

  it("skips one entry per extra proxy when TRUSTED_PROXY_HOPS is set", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "2");
    expect(clientIp(request("6.6.6.6, 1.2.3.4, 172.64.0.1"))).toBe("1.2.3.4");
    // Fewer entries than proxies means the chain is wrong — don't trust any of it.
    expect(clientIp(request("1.2.3.4"))).toBe(UNKNOWN_IP);
  });

  it("returns unknown when the proxy sent no address", () => {
    vi.stubEnv("VERCEL", "");
    expect(clientIp(request())).toBe(UNKNOWN_IP);
  });

  it("takes the first entry on Vercel, which overwrites the header itself", () => {
    vi.stubEnv("VERCEL", "1");
    expect(clientIp(request("1.2.3.4, 10.0.0.1"))).toBe("1.2.3.4");
  });
});

describe("writeRetryAfterMs", () => {
  const expiresAt = new Date(NOW + 30_000);

  it("allows writes up to and including the limit", () => {
    expect(writeRetryAfterMs(1, 30, expiresAt, NOW)).toBe(0);
    expect(writeRetryAfterMs(30, 30, expiresAt, NOW)).toBe(0);
  });

  it("blocks past the limit until the window expires", () => {
    expect(writeRetryAfterMs(31, 30, expiresAt, NOW)).toBe(30_000);
  });

  it("never returns a negative wait", () => {
    expect(writeRetryAfterMs(99, 30, new Date(NOW - 1), NOW)).toBe(0);
  });
});
