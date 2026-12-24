interface CardRow {
  studentId: string;
  card: { subjects: { subject: string; exams: { examType: string }[] }[] } | null;
}

/**
 * Marks some classmates have but a student doesn't, e.g. "English Unit Test", by student id.
 * Students with nothing missing are left out, and so are students with no marks at all (they
 * can't be published anyway). Only a warning: classmates may take different subjects.
 */
export function missingMarks(rows: CardRow[]): Map<string, string[]> {
  const examsOf = (row: CardRow) => (row.card?.subjects ?? []).flatMap(({ subject, exams }) => exams.map((exam) => `${subject} ${exam.examType}`));
  const all = [...new Set(rows.flatMap(examsOf))].sort();
  const missing = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.card) continue;
    const own = new Set(examsOf(row));
    const gaps = all.filter((exam) => !own.has(exam));
    if (gaps.length > 0) missing.set(row.studentId, gaps);
  }
  return missing;
}
