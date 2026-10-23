import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent } from "@/test/api";
import { route } from "./route";
import { notFound } from "./errors";
import { objectId } from "./schemas";

vi.mock("@/lib/reportError", () => ({ reportError: vi.fn() }));
const { reportError } = await import("@/lib/reportError");

setupTestDatabase();

const echo = route(
  { roles: ["admin"], body: z.object({ name: z.string().min(1, "Name is required") }), params: z.object({ id: objectId() }) },
  async ({ body, params, auth }) => ({ name: body.name, id: params.id, role: auth.role })
);

describe("route()", () => {
  const id = "64b000000000000000000001";

  it("returns 401 without a session", async () => {
    const result = await call(echo, { method: "POST", body: { name: "x" }, params: { id } });
    expect(result.status).toBe(401);
    expect(result.json).toEqual({ error: "Unauthorized" });
  });

  it("returns 403 for a role that isn't allowed", async () => {
    const { user } = await createStudent();
    const result = await call(echo, { method: "POST", body: { name: "x" }, params: { id }, cookie: await cookieFor(user) });
    expect(result.status).toBe(403);
  });

  it("returns 400 for malformed JSON instead of a 500", async () => {
    const admin = await createAdmin();
    const result = await call(echo, { method: "POST", rawBody: "{nope", params: { id }, cookie: await cookieFor(admin) });
    expect(result.status).toBe(400);
    expect(result.json.error).toBe("Request body must be valid JSON");
  });

  it("returns the schema's message for an invalid body, and validates params", async () => {
    const cookie = await cookieFor(await createAdmin());
    expect((await call(echo, { method: "POST", body: { name: "" }, params: { id }, cookie })).json).toEqual({ error: "Name is required" });
    expect((await call(echo, { method: "POST", body: { name: "a" }, params: { id: "bad" }, cookie })).json).toEqual({ error: "Invalid ID" });
  });

  it("passes parsed input to the handler and sends its result as JSON", async () => {
    const cookie = await cookieFor(await createAdmin());
    const result = await call(echo, { method: "POST", body: { name: "Asha" }, params: { id }, cookie });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ name: "Asha", id, role: "admin" });
  });

  it("maps HttpError to its status and anything else to a reported 500", async () => {
    const cookie = await cookieFor(await createAdmin());
    const missing = route({}, async () => { throw notFound("Notice not found"); });
    expect(await call(missing, { cookie }).then((r) => [r.status, r.json])).toEqual([404, { error: "Notice not found" }]);

    const broken = route({}, async () => { throw new Error("boom"); });
    const result = await call(broken, { cookie, url: "/api/broken" });
    expect(result.status).toBe(500);
    expect(result.json).toEqual({ error: "Internal server error" });
    expect(reportError).toHaveBeenCalledWith("GET /api/broken", expect.any(Error));
  });

  it("rate-limits writes per user", async () => {
    const cookie = await cookieFor(await createAdmin());
    const write = route({ limit: "request" }, async () => ({ ok: true }));
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await call(write, { method: "POST", cookie })).status);
    expect(statuses.slice(0, 10).every((status) => status === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
