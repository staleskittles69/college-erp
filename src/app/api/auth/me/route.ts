import { ROLES } from "@/lib/authConfig";
import { route } from "@/server/http/route";
import { notFound } from "@/server/http/errors";
import { findProfile } from "@/server/auth/repository";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ROLES, allowPendingPasswordChange: true }, async ({ auth }) => {
  const user = await findProfile(auth.userId);
  if (!user) throw notFound("User not found");
  return {
    id: user._id.toString(),
    email: user.email ?? "",
    role: auth.role,
    name: user.name,
    mustChangePassword: Boolean(user.mustChangePassword),
    supportEndsAt: auth.supportEndsAt?.toISOString(),
  };
});
