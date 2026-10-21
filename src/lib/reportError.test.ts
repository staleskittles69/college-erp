import { describe, it, expect, vi, beforeEach } from "vitest";

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ captureException }));

import { reportError } from "./reportError";

beforeEach(() => {
  captureException.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("reportError", () => {
  it("sends real errors to Sentry, tagged with the scope", () => {
    const error = new Error("db down");
    reportError("Notices GET error", error);
    expect(captureException).toHaveBeenCalledWith(error, { tags: { scope: "Notices GET error" } });
  });

  it("still logs to the console", () => {
    reportError("Notices GET error", new Error("db down"));
    expect(console.error).toHaveBeenCalled();
  });

  it("skips Next.js control-flow errors", () => {
    reportError("x", Object.assign(new Error("dynamic"), { digest: "DYNAMIC_SERVER_USAGE" }));
    reportError("x", Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;replace;/login;307;" }));
    expect(captureException).not.toHaveBeenCalled();
  });
});
