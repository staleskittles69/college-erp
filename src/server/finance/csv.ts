type Cell = string | number | null | undefined;

// A spreadsheet runs text that starts like this as a formula, so a student named "=HYPERLINK(...)"
// could act on the admin's computer. A leading apostrophe makes it plain text.
const FORMULA = /^\s*[=+\-@\t\r]/;

function cell(value: Cell): string {
  if (value == null) return "";
  if (typeof value === "number") return String(value);
  const text = FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const toCsv = (headings: string[], rows: Cell[][]) => [headings, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";

/** The byte order mark makes Excel read names in Indian scripts correctly. */
export function csvResponse(csv: string, name: string): Response {
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
