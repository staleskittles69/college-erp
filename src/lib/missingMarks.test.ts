import { expect, it } from "vitest";
import { missingMarks } from "./missingMarks";

const row = (studentId: string, marks: Record<string, string[]> | null) => ({
  studentId,
  card: marks && { subjects: Object.entries(marks).map(([subject, exams]) => ({ subject, exams: exams.map((examType) => ({ examType })) })) },
});

it("lists marks that classmates have and a student doesn't", () => {
  const result = missingMarks([row("a", { English: ["Unit Test"], Maths: ["Unit Test", "Quiz"] }), row("b", { Maths: ["Unit Test"] }), row("c", null)]);
  expect([...result]).toEqual([["b", ["English Unit Test", "Maths Quiz"]]]);
});
