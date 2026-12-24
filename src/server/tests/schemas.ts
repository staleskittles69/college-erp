import { z } from "zod";
import { isValidTestTime } from "@/lib/utils";
import { isUploadUrl } from "@/lib/uploads";
import { WRONG_STAGE, classFitsBranch } from "@/server/http/schemas";

// Request shapes for /api/tests and /api/tests/[id].

export const BAD_TIME = "Time / Period must look like '10:00 AM' or 'Period 3'.";

const optionalText = z.string().nullish().transform((value) => value || null);
const optionalNumber = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((value) => (value == null || value === "" ? null : Number(value)))
  .refine((value) => value == null || Number.isFinite(value), { error: "Max marks must be a number" });
const dueTime = z
  .string()
  .nullish()
  .transform((value) => value || null)
  .refine((value) => !value || isValidTestTime(value), { error: BAD_TIME });

/** One test: what the single form and PUT send. */
export const TestBody = z
  .object({
    subject: z.string().min(1, "Missing required fields: subject, title, date"),
    title: z.string().min(1, "Missing required fields: subject, title, date"),
    date: z.string().min(1, "Missing required fields: subject, title, date"),
    branch: optionalText,
    semester: optionalNumber,
    section: optionalText,
    testType: optionalText,
    maxMarks: optionalNumber,
    dueTime,
    notes: optionalText,
    // The attachment link is shown to students, so it must be a file uploaded through /api/upload.
    attachmentUrl: z.string().nullish().refine((url) => url == null || isUploadUrl(url), { error: "Attachment must be an uploaded file" }),
    attachmentName: optionalText,
  })
  .refine((body) => classFitsBranch(body.branch, body.semester), { error: WRONG_STAGE })
  .transform(({ attachmentUrl, attachmentName, date, ...fields }) => ({
    fields: { ...fields, date: new Date(date) },
    attachment: { url: attachmentUrl ?? null, name: attachmentName },
  }));

/** Several tests for one branch + year as a linked series. */
export const SeriesBody = z
  .object({
    branch: z.string().min(1, "Branch, year and test type are required for bulk scheduling"),
    semester: z.coerce.number({ error: "Branch, year and test type are required for bulk scheduling" }),
    testType: z.string().min(1, "Branch, year and test type are required for bulk scheduling"),
    seriesLabel: z.string().nullish().transform((label) => label?.trim() || "Test Series"),
    bulk: z.array(z.record(z.string(), z.unknown())).min(1, "At least one test is required"),
  })
  .refine((body) => classFitsBranch(body.branch, body.semester), { error: WRONG_STAGE })
  .transform((body, ctx) => {
    const rows = [];
    for (const [index, row] of body.bulk.entries()) {
      const at = `Row ${index + 1}: `;
      if (!row.subject || !row.date || typeof row.subject !== "string" || typeof row.date !== "string") {
        ctx.addIssue({ code: "custom", message: `${at}subject and date are required` });
        return z.NEVER;
      }
      if (row.dueTime && (typeof row.dueTime !== "string" || !isValidTestTime(row.dueTime))) {
        ctx.addIssue({ code: "custom", message: at + BAD_TIME });
        return z.NEVER;
      }
      const maxMarks = row.maxMarks != null && row.maxMarks !== "" ? Number(row.maxMarks) : null;
      rows.push({
        subject: row.subject,
        title: (typeof row.title === "string" && row.title.trim()) || `${body.testType} - ${row.subject}`,
        date: new Date(row.date),
        branch: body.branch,
        semester: body.semester,
        section: null,
        testType: body.testType,
        maxMarks: Number.isFinite(maxMarks) ? maxMarks : null,
        dueTime: (row.dueTime as string) || null,
        notes: (typeof row.notes === "string" && row.notes) || null,
      });
    }
    return { seriesLabel: body.seriesLabel, testType: body.testType, rows };
  });
