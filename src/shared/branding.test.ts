import { afterEach, describe, expect, it, vi } from "vitest";
import { parseLogoUrl } from "./branding";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("branding", () => {
  it("uses the generic name until one is set", async () => {
    vi.resetModules();
    expect((await import("./branding")).BRAND).toEqual({ name: "University ERP", shortName: "Uni ERP", address: "", logoUrl: "/logo.svg" });
  });

  it("uses the school's own name, also as the short name", async () => {
    vi.stubEnv("NEXT_PUBLIC_INSTITUTION_NAME", " Hill View School ");
    vi.stubEnv("NEXT_PUBLIC_INSTITUTION_ADDRESS", "1 Main Road");
    vi.resetModules();
    expect((await import("./branding")).BRAND).toMatchObject({ name: "Hill View School", shortName: "Hill View School", address: "1 Main Road" });
  });

  it("only takes a local file or an https address as the logo", () => {
    expect(parseLogoUrl("/school.png")).toBe("/school.png");
    expect(parseLogoUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
    for (const bad of ["http://example.com/a.png", "//example.com/a.png", "javascript:alert(1)", "logo.png"]) {
      expect(() => parseLogoUrl(bad)).toThrow();
    }
  });
});
