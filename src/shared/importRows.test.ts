import { describe, expect, it } from "vitest";
import { importColumns, parseClassName, readRows, tidySection } from "./importRows";
import { parseCsv, toCsv } from "./csv";

const columns = importColumns("students", true);
let next = 0;
const read = (sheet: unknown[][]) => readRows(sheet, columns, () => `key-${next++}`);

describe("reading a sheet", () => {
  it("finds the headings under a title, in any order and under other names, and skips blank lines", () => {
    const { rows, error } = read([["Admissions 2027"], ["Sec", "Student Name", "SEM", "Dept", "Parent Mobile"], ["a", " Asha  Rao ", 3, "CSE", 9876543210], [null, "", null], ["b", "Ravi", 1, "ECE", null]]);
    expect(error).toBeUndefined();
    expect(rows).toMatchObject([
      { line: 3, name: "Asha Rao", semester: "3", branch: "CSE", section: "a", parentPhone: "9876543210" },
      { line: 5, name: "Ravi" },
    ]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
  });

  it("says what is missing", () => {
    expect(read([["Name", "Branch"], ["Asha", "CSE"]]).error).toBe("The sheet is missing these headings: Semester, Section.");
    expect(read([["hello"], ["world"]]).error).toMatch(/No headings found/);
    expect(read([]).error).toMatch(/No headings found/);
    expect(read([["Name", "Branch", "Semester", "Section"]]).error).toMatch(/nobody listed/);
  });
});

it("reads class names and sections the way schools write them", () => {
  expect(["Nursery", "lkg", "UKG", "1", "Class 5", "V", "XII", "10th", "13", "0", "abc"].map(parseClassName)).toEqual([1, 2, 3, 4, 8, 8, 15, 13, null, null, null]);
  expect(["a", "Section A", "1", "section 2", "Rose"].map(tidySection)).toEqual(["A", "A", "Section 1", "Section 2", "Rose"]);
});

it("reads back the CSV it writes, including commas, quotes and line breaks", () => {
  const rows = [["Rao, Asha", 'The "best"'], ["two\nlines", ""]];
  expect(parseCsv("\uFEFF" + toCsv(["A", "B"], rows))).toEqual([["A", "B"], ...rows]);
});
