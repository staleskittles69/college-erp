"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { useModules } from "@/contexts/ModulesContext";
import { messageOf, sendJson } from "@/lib/sendJson";
import { BYTE_ORDER_MARK, toCsv } from "@/shared/csv";
import { type CheckedRow, IMPORT_BATCH, type ImportKind, type ImportResult, type ImportRow, importColumns, readRows } from "@/shared/importRows";
import { downloadText, readSheetFile } from "./readFile";

type Row = ImportRow & { check: CheckedRow };

const card = "bg-white rounded-xl border border-gray-200 p-5";
const primary = "px-4 py-2 rounded-lg bg-orange-600 text-white text-sm font-medium hover:bg-orange-700 disabled:opacity-50";
const secondary = "inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50";

const needsLook = (row: Row) => row.check.problems.length > 0 || row.check.duplicate || Boolean(row.check.parentLink?.confirm) || row.check.notes.length > 0;
const people = (count: number, kind: ImportKind) => `${count} ${kind === "students" ? "student" : "teacher"}${count === 1 ? "" : "s"}`;

export default function ImportPanel() {
  const { moduleEnabled } = useModules();
  const withParents = moduleEnabled("parents");
  const [kind, setKind] = useState<ImportKind>("students");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [duplicatesToAdd, setDuplicatesToAdd] = useState<Set<string>>(new Set());
  const [sameParent, setSameParent] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Map<string, ImportResult>>(new Map());
  const [busy, setBusy] = useState<"" | "checking" | "importing">("");
  const [started, setStarted] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const columns = useMemo(() => importColumns(kind, withParents), [kind, withParents]);
  const chosen = rows.filter((row) => row.check.problems.length === 0 && (!row.check.duplicate || duplicatesToAdd.has(row.key)));
  const waiting = chosen.filter((row) => !results.get(row.key)?.ok);
  const added = rows.filter((row) => results.get(row.key)?.ok);
  const sorted = useMemo(() => [...rows].sort((a, b) => Number(needsLook(b)) - Number(needsLook(a)) || a.line - b.line), [rows]);

  // The passwords exist only on this page, so warn before they're lost.
  const unsaved = busy === "importing" || (added.length > 0 && !downloaded);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function reset() {
    setFileName("");
    setRows([]);
    setDuplicatesToAdd(new Set());
    setSameParent(new Set());
    setResults(new Map());
    setStarted(false);
    setDownloaded(false);
    setError("");
    if (fileInput.current) fileInput.current.value = "";
  }

  async function check(file: File) {
    reset();
    setBusy("checking");
    try {
      const read = readRows(await readSheetFile(file), columns, () => crypto.randomUUID());
      if (read.error) throw new Error(read.error);
      const checks = await sendJson<CheckedRow[]>("/api/admin/import/check", "POST", { kind, rows: read.rows });
      const byKey = new Map(checks.map((checked) => [checked.key, checked]));
      setRows(read.rows.map((row) => ({ ...row, check: byKey.get(row.key)! })));
      setFileName(file.name);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy("");
    }
  }

  async function save() {
    setBusy("importing");
    setStarted(true);
    setDownloaded(false);
    setError("");
    try {
      for (let index = 0; index < waiting.length; index += IMPORT_BATCH) {
        const batch = waiting.slice(index, index + IMPORT_BATCH).map(({ check, ...row }) => ({
          ...row,
          linkParent: Boolean(check.parentLink && (!check.parentLink.confirm || sameParent.has(row.key))),
        }));
        const saved = await sendJson<ImportResult[]>("/api/admin/import", "POST", { kind, rows: batch });
        setResults((current) => new Map([...current, ...saved.map((result) => [result.key, result] as const)]));
      }
    } catch (reason) {
      setError(`The import stopped: ${messageOf(reason)} Press the button to carry on. Nobody will be added twice.`);
    } finally {
      setBusy("");
    }
  }

  function downloadLogins() {
    const headings = ["Name", kind === "students" ? "Class" : "Department", "Roll no", "Login", "Password", "Parent login", "Parent password", "Note"];
    const lines = added.map((row) => {
      const result = results.get(row.key)!;
      return [row.name, row.check.place, result.rollNo, result.login, result.password ?? "Already chosen by them", result.parentLogin, result.parentPassword, result.note];
    });
    downloadText(BYTE_ORDER_MARK + toCsv(headings, lines), `${kind}-logins.csv`);
    setDownloaded(true);
  }

  const toggle = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
  };

  function statusOf(row: Row) {
    const result = results.get(row.key);
    if (result) {
      return (
        <p className={result.ok && !result.note ? "text-green-700" : "text-red-700"}>
          {result.ok ? result.note ?? "Added" : result.error}
        </p>
      );
    }
    const { problems, notes, duplicate, parentLink } = row.check;
    if (problems.length > 0) return <p className="text-red-700">{problems.join(". ")}</p>;
    return (
      <div className="space-y-1">
        {duplicate && (
          <label className="flex items-start gap-2 text-amber-800">
            <input type="checkbox" className="mt-0.5" disabled={started} checked={duplicatesToAdd.has(row.key)} onChange={() => setDuplicatesToAdd(toggle(duplicatesToAdd, row.key))} />
            Same name as another student in this class. Tick to add them anyway.
          </label>
        )}
        {parentLink?.confirm && (
          <label className="flex items-start gap-2 text-amber-800">
            <input type="checkbox" className="mt-0.5" disabled={started} checked={sameParent.has(row.key)} onChange={() => setSameParent(toggle(sameParent, row.key))} />
            This parent email belongs to {parentLink.name}. Tick if it&apos;s the same person. Otherwise only the student is added.
          </label>
        )}
        {notes.map((note) => <p key={note} className="text-gray-600">{note}</p>)}
        {!duplicate && !parentLink?.confirm && notes.length === 0 && <p className="text-gray-500">Ready</p>}
      </div>
    );
  }

  const blocked = rows.filter((row) => row.check.problems.length > 0).length;

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Import" subtitle="Add many students or teachers at once from an Excel or CSV file" />

      <section className={card} data-tour="import-file">
        <div className="flex gap-2" role="group" aria-label="What to import">
          {(["students", "teachers"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              disabled={busy !== "" || unsaved}
              onClick={() => { reset(); setKind(option); }}
              className={`px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50 ${kind === option ? "bg-orange-50 text-orange-700" : "text-gray-600 hover:bg-gray-50"}`}
            >
              {option === "students" ? "Students" : "Teachers"}
            </button>
          ))}
        </div>

        <p className="text-sm text-gray-600 mt-4">Your sheet needs these headings, in any order:</p>
        <dl className="mt-2 grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
          {columns.map((column) => (
            <div key={column.field} className="flex gap-2">
              <dt className="font-medium text-gray-900 whitespace-nowrap">{column.heading}</dt>
              <dd className="text-gray-500">{column.help}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap gap-3 mt-4">
          <button type="button" className={secondary} onClick={() => downloadText(BYTE_ORDER_MARK + toCsv(columns.map((column) => column.heading), []), `${kind}-template.csv`)}>
            <Download className="w-4 h-4" aria-hidden /> Download a blank template
          </button>
          <button type="button" className={secondary} disabled={busy !== "" || unsaved} onClick={() => fileInput.current?.click()}>
            <FileUp className="w-4 h-4" aria-hidden /> {busy === "checking" ? "Checking…" : "Choose a file"}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,.csv"
            className="hidden"
            aria-label="Spreadsheet to import"
            onChange={(event) => event.target.files?.[0] && check(event.target.files[0])}
          />
        </div>
        <p className="text-xs text-gray-500 mt-3">Choosing a file only checks it. Nothing is saved until you confirm.</p>
      </section>

      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg px-4 py-3">{error}</p>}

      {rows.length > 0 && (
        <section className={card}>
          <h2 className="font-semibold text-gray-900">{fileName}</h2>
          <p role="status" className="text-sm text-gray-600 mt-1">
            {started
              ? `${added.length} of ${people(chosen.length, kind)} added.`
              : `${people(chosen.length, kind)} ready to add.${blocked > 0 ? ` ${blocked} can't be added until the sheet is fixed.` : ""}`}
          </p>

          <div className="flex flex-wrap gap-3 mt-4">
            {waiting.length > 0 && (
              <button type="button" className={primary} disabled={busy !== ""} onClick={save}>
                {busy === "importing" ? "Adding… keep this page open" : started ? `Try the remaining ${waiting.length} again` : `Add ${people(waiting.length, kind)}`}
              </button>
            )}
            {added.length > 0 && busy === "" && (
              <button type="button" className={waiting.length > 0 ? secondary : primary} onClick={downloadLogins}>Download logins and passwords</button>
            )}
            {added.length > 0 && busy === "" && downloaded && (
              <button type="button" className={secondary} onClick={reset}>Import another file</button>
            )}
          </div>
          {added.length > 0 && (
            <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-4 py-3 mt-4">
              Download the passwords before leaving this page. They aren&apos;t kept anywhere, so they can&apos;t be shown again. Everyone picks their own at their first login. Delete the file once you&apos;ve handed them out.
            </p>
          )}

          <div className="overflow-x-auto mt-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th scope="col" className="py-2 pr-4 font-medium">Row</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Name</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{kind === "students" ? "Class" : "Department"}</th>
                  <th scope="col" className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => (
                  <tr key={row.key} className="border-b border-gray-100 align-top">
                    <td className="py-2 pr-4 text-gray-500">{row.line}</td>
                    <td className="py-2 pr-4 text-gray-900">{row.name ?? "—"}</td>
                    <td className="py-2 pr-4 text-gray-600">{row.check.place || "—"}</td>
                    <td className="py-2">{statusOf(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
