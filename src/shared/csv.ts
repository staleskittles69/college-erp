// Writing and reading CSV. Safe for the browser.

type Cell = string | number | null | undefined;

// A spreadsheet runs text that starts like this as a formula, so a student named "=HYPERLINK(...)"
// could act on the admin's computer. A leading apostrophe makes it plain text.
const FORMULA = /^\s*[=+\-@\t\r]/;

/** Makes Excel read names in Indian scripts correctly. Goes at the very start of a CSV file. */
export const BYTE_ORDER_MARK = "\uFEFF";

function cell(value: Cell): string {
  if (value == null) return "";
  if (typeof value === "number") return String(value);
  const text = FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const toCsv = (headings: string[], rows: Cell[][]) => [headings, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";

/** Splits CSV text into rows of cells, including quoted cells with commas or line breaks in them. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  const input = text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text;
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char !== '"') value += char;
      else if (input[index + 1] === '"') {
        value += '"';
        index++;
      } else quoted = false;
    } else if (char === '"' && value === "") quoted = true;
    else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index++;
      rows.push([...row, value]);
      row = [];
      value = "";
    } else value += char;
  }
  if (value !== "" || row.length > 0) rows.push([...row, value]);
  return rows;
}
