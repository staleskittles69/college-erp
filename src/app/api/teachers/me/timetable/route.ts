import { route } from "@/server/http/route";
import { findTeacherByUserId } from "@/server/teachers/repository";
import { getTeacherClasses } from "@/server/teachers/schedule";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["teacher"] }, async ({ auth }) => {
  const teacher = await findTeacherByUserId(auth.userId);
  return { classes: teacher ? await getTeacherClasses(teacher) : [] };
});
