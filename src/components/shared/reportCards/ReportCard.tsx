import type { ReportCardContent } from "@/models/ReportCard";
import { yearName } from "@/lib/terms";

interface ReportCardProps {
  card: ReportCardContent;
  academicYear: number;
  term: number;
  /** Not published yet, so it still changes as marks come in. */
  preview?: boolean;
}

const cell = "border border-gray-300 px-1.5 py-2 sm:px-3";
// On phones the exams go under the subject name, so the grade fits on screen.
const wideOnly = "hidden sm:table-cell print:table-cell";

/** One term's report card, laid out to print on a single A4 page. */
export function ReportCard({ card, academicYear, term, preview }: ReportCardProps) {
  const details = [
    ["Name", card.name],
    ["Roll number", card.rollNo],
    ["Class", card.className],
    ["Class teacher", card.classTeacher || "Not set"],
  ];
  const { present, total } = card.attendance;

  return (
    <article className="rounded-xl border border-gray-200 bg-white p-4 sm:p-8 text-sm text-gray-800 print:rounded-none print:border-0 print:p-0" data-tour="report-card">
      <header className="border-b border-gray-300 pb-4 text-center">
        <h2 className="text-xl font-bold">Report Card</h2>
        <p className="mt-1 text-gray-600">Term {term}, {yearName(academicYear)}</p>
        {preview && <p className="mt-2 text-xs font-medium text-orange-700">Draft: not published yet</p>}
      </header>

      <dl className="grid grid-cols-1 gap-x-8 gap-y-2 py-4 sm:grid-cols-2 print:grid-cols-2">
        {details.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="w-28 shrink-0 text-gray-500">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-gray-50">
              <th className={cell}>Subject</th>
              <th className={`${cell} ${wideOnly}`}>Exams</th>
              <th className={cell}>Total</th>
              <th className={cell}>Percent</th>
              <th className={cell}>Grade</th>
            </tr>
          </thead>
          <tbody>
            {card.subjects.map((subject) => {
              const exams = subject.exams.map((exam) => `${exam.examType} ${exam.obtained}/${exam.max}`).join(", ");
              return (
              <tr key={subject.subject}>
                <td className={`${cell} font-medium`}>
                  {subject.subject}
                  <span className="block text-xs font-normal text-gray-600 sm:hidden print:hidden">{exams}</span>
                </td>
                <td className={`${cell} ${wideOnly} text-gray-600`}>{exams}</td>
                <td className={cell}>{subject.obtained}/{subject.max}</td>
                <td className={cell}>{subject.pct}%</td>
                <td className={`${cell} font-semibold`}>{subject.grade}</td>
              </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50 font-semibold">
              <td className={cell}>Overall</td>
              <td className={`${cell} ${wideOnly}`} />
              <td className={cell}>{card.obtained}/{card.max}</td>
              <td className={cell}>{card.pct}%</td>
              <td className={cell}>{card.grade}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <dl className="space-y-2 py-4">
        <div className="flex gap-2"><dt className="w-28 shrink-0 text-gray-500">Attendance</dt><dd>{total > 0 ? `Present ${present} of ${total} days` : "No registers this term"}</dd></div>
        <div className="flex gap-2"><dt className="w-28 shrink-0 text-gray-500">Result</dt><dd className="font-medium">{card.result}</dd></div>
        <div className="flex gap-2"><dt className="w-28 shrink-0 text-gray-500">Remarks</dt><dd className="min-w-0 break-words">{card.remarks || "None"}</dd></div>
      </dl>
      <p className="text-xs text-gray-500">Grades: A1 91 and above, A2 81, B1 71, B2 61, C1 51, C2 41, D 33, E below 33.</p>

      <div className="hidden justify-between pt-16 text-xs text-gray-600 print:flex">
        {["Class teacher", "Principal", "Parent"].map((who) => <span key={who} className="w-40 border-t border-gray-400 pt-1 text-center">{who}</span>)}
      </div>
    </article>
  );
}
