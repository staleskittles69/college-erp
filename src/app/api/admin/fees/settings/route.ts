import { z } from "zod";
import { route } from "@/server/http/route";
import { feeSettings, updateFeeSettings } from "@/server/fees/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin", "accountant"] }, () => feeSettings());

const fee = z.number({ error: "Enter a valid fee for every room type" }).finite().min(0, "Enter a valid fee for every room type");
// "YYYY-MM-DD" → UTC midnight; "" or null clears the date.
const day = z
  .union([z.literal(""), z.null(), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid due date")])
  .transform((value, ctx) => {
    if (!value) return null;
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: "custom", message: "Enter a valid due date" });
      return z.NEVER;
    }
    return date;
  });

const Body = z.object({
  hostelFees: z.object({ twoAc: fee, twoNonAc: fee, threeAc: fee, threeNonAc: fee }, { error: "Enter a valid fee for every room type" }).optional(),
  hostelDueDate: day.optional(),
  transportDueDate: day.optional(),
});

// Update hostel prices and/or due dates. Send only the fields being changed.
export const PUT = route({ roles: ["admin", "accountant"], body: Body }, ({ auth, body }) => updateFeeSettings(auth, body));
