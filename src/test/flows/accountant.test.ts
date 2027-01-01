import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent } from "@/test/api";
import { POST as createSchedule } from "@/app/api/admin/finance/schedules/route";
import { POST as issue } from "@/app/api/admin/finance/schedules/[id]/issue/route";
import { POST as pay } from "@/app/api/admin/finance/invoices/[id]/payments/route";
import { collegeDateISO } from "@/lib/utils";
import AuditLog from "@/models/AuditLog";
import StudentInvoice from "@/models/StudentInvoice";

// A school, because schools have every module.
vi.hoisted(() => void (process.env.NEXT_PUBLIC_INSTITUTION_TYPE = "school"));

setupTestDatabase();

const API = path.resolve("src/app/api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** Everything an accountant may call. Anything else, including routes added later, must refuse them. */
const OPEN = [
  /^(GET|POST|PUT|PATCH|DELETE) admin\/(finance|fees)(\/|$)/,
  /^GET (departments|admin\/sections|auth\/me)$/,
  /^POST auth\/(change-password|sessions\/revoke-all)$/,
  /^(GET|PATCH) notifications(\/|$)/,
  /^(POST|DELETE) push\/subscribe$/,
];
// No login needed, or checked by something other than a role.
const NOT_BY_ROLE = /^\w+ (platform\/|auth\/(login|logout|forgot-password|reset-password)$)/;

describe("accountant", () => {
  it("can open the fees routes and nothing else", async () => {
    const accountant = await createAdmin({ role: "accountant" });
    const wrong: string[] = [];
    let refused = 0;
    let allowed = 0;
    const files = (fs.readdirSync(API, { recursive: true }) as string[]).filter((file) => path.basename(file) === "route.ts");
    for (const file of files) {
      const handlers = await import(/* @vite-ignore */ pathToFileURL(path.join(API, file)).href);
      const name = path.dirname(file).replace(/\\/g, "/");
      for (const method of METHODS.filter((method) => handlers[method])) {
        const key = `${method} ${name}`;
        if (NOT_BY_ROLE.test(key)) continue;
        const id = new mongoose.Types.ObjectId().toString();
        const params = Object.fromEntries([...name.matchAll(/\[(\w+)\]/g)].map(([, param]) => [param, id]));
        const { status } = await call(handlers[method], {
          method,
          url: `/api/${name.replace(/\[\w+\]/g, id)}`,
          params,
          body: method === "GET" ? undefined : {},
          cookie: await cookieFor(accountant), // new each time, since one route ends every session
        });
        const isOpen = OPEN.some((pattern) => pattern.test(key));
        if (isOpen) allowed++;
        else refused++;
        if ((status === 403) === isOpen || status === 401) wrong.push(`${key}: ${status}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(allowed).toBeGreaterThan(20);
    expect(refused).toBeGreaterThan(80);
  });

  it("has their payments written to the audit log", async () => {
    const accountant = await createAdmin({ role: "accountant", name: "Ravi" });
    const cookie = await cookieFor(accountant);
    await createStudent({ branch: "PRIMARY", year: 8 });
    const fee = await call(createSchedule, {
      method: "POST", cookie,
      body: { name: "Tuition", academicYear: "2026-27", dueDate: "2026-07-01", items: [{ label: "Tuition", amount: 1000 }] },
    });
    await call(issue, { method: "POST", cookie, params: { id: fee.json.id } });
    const invoice = await StudentInvoice.findOne();
    const paid = await call(pay, {
      method: "POST", cookie, params: { id: invoice!._id.toString() },
      body: { amount: 400, method: "cash", on: collegeDateISO(), requestId: crypto.randomUUID() },
    });
    expect(paid.status, JSON.stringify(paid.json)).toBe(200);
    const entries = await AuditLog.find({ actorRole: "accountant" }).lean();
    expect(entries.map((entry) => entry.actorName)).toContain("Ravi");
    expect(entries.length).toBeGreaterThanOrEqual(3);
  });
});
