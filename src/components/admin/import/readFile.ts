import { parseCsv } from "@/shared/csv";

/** Reads the first sheet of an Excel or CSV file in the browser. The file itself is never uploaded. */
export async function readSheetFile(file: File): Promise<unknown[][]> {
  const name = file.name.toLowerCase();
  if (file.size > 5 * 1024 * 1024) throw new Error("That file is over 5 MB. Keep only the list of people in it.");
  if (name.endsWith(".csv")) {
    const bytes = await file.arrayBuffer();
    try {
      return parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      // Excel on Windows saves plain "CSV" files in this older encoding.
      return parseCsv(new TextDecoder("windows-1252").decode(bytes));
    }
  }
  if (!name.endsWith(".xlsx")) throw new Error("Choose an Excel (.xlsx) or CSV file. An older .xls file can be saved as .xlsx from Excel.");
  const { readSheet } = await import("read-excel-file/browser");
  try {
    return await readSheet(file);
  } catch {
    throw new Error("That Excel file couldn't be opened. Save it again as .xlsx, without a password, and retry.");
  }
}

export function downloadText(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
