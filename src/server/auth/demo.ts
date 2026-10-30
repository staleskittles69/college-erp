import { DEMO_ACCOUNT_LOCKED, isDemoAccount } from "@/lib/demoAccounts";
import { forbidden } from "@/server/http/errors";
import User from "@/models/User";

/** Stops a visitor from breaking a shared demo login (see lib/demoAccounts.ts). */
export function refuseIfDemoEmail(email: string | null | undefined) {
  if (isDemoAccount(email)) throw forbidden(DEMO_ACCOUNT_LOCKED);
}

export async function refuseIfDemoUser(userId: string) {
  const user = await User.findById(userId).select("email").lean<{ email?: string }>();
  refuseIfDemoEmail(user?.email);
}
