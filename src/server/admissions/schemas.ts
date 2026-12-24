import { z } from "zod";
import { RELATIONS } from "@/lib/admissions";
import { WRONG_STAGE, classFitsBranch, isoDate, optionalText } from "@/server/http/schemas";

export const DETAILS_ERROR = "Fill in the child's name, class and school year, and a parent's name and phone number";

export const applicantDetails = z
  .object({
    name: z.string().trim().min(1).max(100),
    dob: z.union([z.literal(""), isoDate()]),
    gender: optionalText(20),
    branch: z.string().min(1),
    year: z.coerce.number().int(),
    academicYear: z.coerce.number().int(),
    previousSchool: optionalText(150),
    relation: z.enum(RELATIONS),
    parentName: z.string().trim().min(1).max(100),
    parentPhone: z.string().trim().regex(/^[+\d][\d\s-]{6,18}$/, "Enter a valid phone number"),
    parentEmail: z.union([z.literal(""), z.email("Enter a valid email, or leave it blank")]),
    address: optionalText(300),
  })
  .refine((details) => classFitsBranch(details.branch, details.year), { error: WRONG_STAGE });
