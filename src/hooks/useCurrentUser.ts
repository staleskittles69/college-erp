import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { useFetch } from "@/hooks/useFetch";
import { disablePush } from "@/lib/push";
import type { CurrentUser } from "@/shared/types";

/** Who is logged in (from /api/auth/me), and a logout that ends the session and goes to /login. */
export function useCurrentUser() {
  const router = useRouter();
  const { data: user, loading } = useFetch<CurrentUser | null>("/api/auth/me", null);

  const logout = useCallback(async () => {
    // Stop this device getting the old user's notifications (needs the session, so before logging out).
    await disablePush();
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
  }, [router]);

  return { user, loading, logout };
}
