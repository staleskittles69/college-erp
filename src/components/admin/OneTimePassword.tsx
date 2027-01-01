/** A new password, shown once so the admin can pass it on. */
export function OneTimePassword({ name, password, onDone }: { name: string; password: string; onDone: () => void }) {
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
      <span>
        One-time password for {name}: <code className="select-all font-semibold">{password}</code>. Write it down now, it won&apos;t be shown again.
      </span>
      <button type="button" onClick={onDone} className="font-medium underline">Done</button>
    </div>
  );
}
