import mongoose from "mongoose";
import { z } from "zod";
import { route } from "@/server/http/route";
import { jsonObject } from "@/server/http/schemas";
import { badRequest } from "@/server/http/errors";
import { assignMentor, getMentor, parseSection } from "@/server/sectionMentors/service";

export const dynamic = "force-dynamic";

// GET /api/admin/section-mentor?branch=CSE&year=1&section=Section%201 — who mentors that section, if anyone.
export const GET = route({ roles: ["admin"], query: z.record(z.string(), z.string()) }, async ({ query }) =>
  getMentor(await parseSection(query))
);

// PUT /api/admin/section-mentor { branch, year, section, teacherId | null } — set (or clear) the section's mentor.
export const PUT = route({ roles: ["admin"], body: jsonObject }, async ({ auth, body }) => {
  const section = await parseSection(body);
  const { teacherId } = body;
  if (teacherId !== null && (typeof teacherId !== "string" || !mongoose.Types.ObjectId.isValid(teacherId))) {
    throw badRequest("Invalid teacher");
  }
  return assignMentor(auth, section, teacherId);
});
