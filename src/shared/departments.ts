// The departments a fresh install starts with. The Department collection is the source of truth
// once it's seeded (Admin → Teachers → seed, or the seed scripts); this list is only the default.
// `name` is the branch code stored on students and classes ("CSE"), `rollCode` its 3 letters in
// roll numbers ("25MEC00001").
export interface DepartmentDefaults {
  slug: string;
  name: string;
  label: string;
  color: string;
  rollCode: string;
}

export const DEFAULT_DEPARTMENTS: DepartmentDefaults[] = [
  { slug: "cse", name: "CSE", label: "Computer Science & Engineering", color: "border-indigo-200 hover:border-indigo-400", rollCode: "CSE" },
  { slug: "ece", name: "ECE", label: "Electronics & Communication", color: "border-blue-200 hover:border-blue-400", rollCode: "ECE" },
  { slug: "me", name: "ME", label: "Mechanical Engineering", color: "border-orange-200 hover:border-orange-400", rollCode: "MEC" },
  { slug: "ce", name: "CE", label: "Civil Engineering", color: "border-green-200 hover:border-green-400", rollCode: "CIV" },
  { slug: "eee", name: "EEE", label: "Electrical & Electronics Engineering", color: "border-rose-200 hover:border-rose-400", rollCode: "EEE" },
];
