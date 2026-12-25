import Link from "next/link";

/** Shown in place of a page whose module is switched off. */
export function ModuleOffNotice({ home }: { home: string | null }) {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-gray-200 bg-white p-8 text-center">
      <h2 className="text-lg font-semibold text-gray-900">This page isn&apos;t available</h2>
      <p className="mt-2 text-sm text-gray-600">
        This feature isn&apos;t switched on for your institution. If you think it should be, ask your admin office.
      </p>
      {home && (
        <Link href={home} className="mt-5 inline-block rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700">
          Go to the dashboard
        </Link>
      )}
    </div>
  );
}
