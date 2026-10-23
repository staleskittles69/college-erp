import { z } from "zod";
import { GATE_PASS_NOTE_MAX_LENGTH } from "@/lib/gatePass";

/** { action, note } for mentor and admin decisions. Rejecting needs a reason for the student. */
export const DecisionBody = z
  .object({
    action: z.enum(["approve", "reject"], { error: "Invalid action" }),
    note: z.string().nullish().transform((note) => note?.trim() ?? ""),
    parentConfirmed: z.boolean().optional(),
  })
  .refine((body) => body.action !== "reject" || body.note.length >= 3, { error: "Please give the student a reason." })
  .refine((body) => body.note.length <= GATE_PASS_NOTE_MAX_LENGTH, { error: `Note must be ${GATE_PASS_NOTE_MAX_LENGTH} characters or fewer.` });
