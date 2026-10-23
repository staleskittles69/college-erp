import { route } from "@/server/http/route";
import { notFound } from "@/server/http/errors";
import { findUserNameEmail } from "@/server/teachers/repository";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["teacher"] }, async ({ auth }) => {
  const user = await findUserNameEmail(auth.userId);
  if (!user) throw notFound("Not found");
  return { userId: auth.userId, name: user.name, email: user.email };
});
