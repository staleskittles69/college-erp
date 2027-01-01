import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import type { Types } from "mongoose";
import Parent from "@/models/Parent";
import User from "@/models/User";
import Student from "@/models/Student";
import Teacher from "@/models/Teacher";
import { startSession } from "@/server/auth/sessions";
import { AUTH_COOKIE, Role } from "@/lib/authConfig";

type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

interface CallOptions {
  method?: string;
  /** Path plus query, e.g. "/api/attendance?branch=CSE". */
  url?: string;
  body?: unknown;
  /** Raw body text, for testing malformed JSON. */
  rawBody?: string;
  params?: Record<string, string>;
  cookie?: string;
  /** Extra request headers, e.g. x-forwarded-for. */
  headers?: Record<string, string>;
}

/** Calls a route handler the way Next does and returns the status plus parsed JSON. */
export async function call(handler: Handler, options: CallOptions = {}) {
  const { method = "GET", url = "/api/test", body, rawBody, params = {}, cookie } = options;
  const headers: Record<string, string> = { "content-type": "application/json", "user-agent": "vitest", ...options.headers };
  if (cookie) headers.cookie = cookie;
  const request = new NextRequest(`http://localhost${url}`, {
    method,
    headers,
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const response = await handler(request, { params: Promise.resolve(params) });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  // `any`: tests poke at arbitrary response shapes.
  return { status: response.status, json: json as any, response };
}

/** A logged-in session cookie for `user`, created through the real login session code. */
export async function cookieFor(user: { _id: { toString(): string }; role: Role; mustChangePassword?: boolean }) {
  const response = NextResponse.json({});
  const token = await startSession(user, new NextRequest("http://localhost/api/auth/login"), response);
  return `${AUTH_COOKIE}=${token}`;
}

let counter = 0;
const hash = bcrypt.hashSync("password123", 4);

export async function createAdmin(overrides: Record<string, unknown> = {}) {
  counter++;
  return User.create({ name: `Admin ${counter}`, email: `admin${counter}@college.edu`, password: hash, role: "admin", ...overrides });
}

export async function createTeacher(
  options: { department?: string; teaching?: { branch: string; year: number; sections: string[] }[]; name?: string } = {}
) {
  counter++;
  const name = options.name ?? `Teacher ${counter}`;
  const user = await User.create({ name, email: `teacher${counter}@college.edu`, password: hash, role: "teacher" });
  const teacher = await Teacher.create({
    userId: user._id,
    name,
    employeeId: `EMP${counter}`,
    department: options.department ?? "cse",
    teaching: options.teaching ?? [{ branch: "CSE", year: 2, sections: ["Section 1"] }],
  });
  return { user, teacher };
}

export async function createStudent(
  options: { branch?: string; year?: number; section?: string; name?: string; rollNumber?: number; rollNo?: string } = {}
) {
  counter++;
  const branch = options.branch ?? "CSE";
  const year = options.year ?? 2;
  const section = options.section ?? "Section 1";
  const name = options.name ?? `Student ${counter}`;
  const rollNo = options.rollNo ?? `25${branch}${String(counter).padStart(5, "0")}`;
  const user = await User.create({
    name,
    email: `${rollNo.toLowerCase()}@college.edu`,
    password: hash,
    role: "student",
    branch,
    year,
    section,
    rollNumber: options.rollNumber ?? counter,
  });
  const student = await Student.create({ userId: user._id, name, rollNo, branch, semester: year * 2 - 1, section });
  return { user, student };
}

/** A parent login linked to the given students' user ids. */
export async function createParent(childIds: (Types.ObjectId | string)[], name = "Test Parent") {
  counter += 1;
  const user = await User.create({ name, email: `parent${counter}@example.com`, password: hash, role: "parent" });
  await Parent.create({ userId: user._id, children: childIds });
  return user;
}
