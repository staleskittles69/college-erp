"use client";

import { useCurrentUser } from "@/hooks/useCurrentUser";

/** Replaces the whole portal while the site is suspended. */
export function SuspendedNotice({ message }: { message: string }) {
  const { logout } = useCurrentUser();
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
      <div className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-8 text-center">
        <h1 className="text-xl font-bold text-gray-900">This site is paused</h1>
        <p className="mt-3 whitespace-pre-line text-sm text-gray-600">{message}</p>
        <button onClick={logout} className="mt-6 rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700">
          Log out
        </button>
      </div>
    </main>
  );
}
