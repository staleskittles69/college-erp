import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { classFields, termFields } from "@/server/reportCards/schemas";
import { listClassCards, saveRemarks } from "@/server/reportCards/service";

export const dynamic = "force-dynamic";

const Scope = z.object({ ...classFields, ...termFields });
const MISSING = "Choose a class, section and term";

export const GET = route({ roles: ["admin", "teacher"], query: Scope, queryError: MISSING }, ({ auth, query }) => listClassCards(auth, query));

const Remarks = Scope.extend({ studentId: objectId("studentId required"), remarks: z.string().trim().max(500) });
export const PUT = route({ roles: ["admin", "teacher"], body: Remarks, bodyError: "Remarks can be up to 500 characters" }, ({ auth, body }) => saveRemarks(auth, body));
