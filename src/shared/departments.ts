// The departments a fresh install starts with. The Department collection is the source of truth
// once it's seeded (Admin → Teachers → seed, or the seed scripts); this list is only the default.
// `name` is the branch code stored on students and classes ("CSE"), `rollCode` its 3 letters in
// roll numbers ("25MEC00001").
//
// In a school these are the stages (and, for Classes 11 and 12, the streams). `years` lists the
// class numbers each one holds: Nursery = 1, LKG = 2, UKG = 3, Class 1 = 4 … Class 12 = 15.
import { IS_SCHOOL } from "./institution";

export interface DepartmentDefaults {
  slug: string;
  name: string;
  label: string;
  color: string;
  rollCode: string;
}

const COLLEGE_BRANCHES: DepartmentDefaults[] = [
  { slug: "cse", name: "CSE", label: "Computer Science & Engineering", color: "border-indigo-200 hover:border-indigo-400", rollCode: "CSE" },
  { slug: "ece", name: "ECE", label: "Electronics & Communication", color: "border-blue-200 hover:border-blue-400", rollCode: "ECE" },
  { slug: "me", name: "ME", label: "Mechanical Engineering", color: "border-orange-200 hover:border-orange-400", rollCode: "MEC" },
  { slug: "ce", name: "CE", label: "Civil Engineering", color: "border-green-200 hover:border-green-400", rollCode: "CIV" },
  { slug: "eee", name: "EEE", label: "Electrical & Electronics Engineering", color: "border-rose-200 hover:border-rose-400", rollCode: "EEE" },
];

export interface SchoolStage extends DepartmentDefaults {
  years: number[];
}

export const SCHOOL_STAGES: SchoolStage[] = [
  { slug: "pre-primary", name: "PRE-PRIMARY", label: "Nursery, LKG and UKG", color: "border-rose-200 hover:border-rose-400", rollCode: "PRE", years: [1, 2, 3] },
  { slug: "primary", name: "PRIMARY", label: "Classes 1 to 5", color: "border-orange-200 hover:border-orange-400", rollCode: "PRI", years: [4, 5, 6, 7, 8] },
  { slug: "middle", name: "MIDDLE", label: "Classes 6 to 8", color: "border-green-200 hover:border-green-400", rollCode: "MID", years: [9, 10, 11] },
  { slug: "secondary", name: "SECONDARY", label: "Classes 9 and 10", color: "border-blue-200 hover:border-blue-400", rollCode: "SEC", years: [12, 13] },
  { slug: "science", name: "SCIENCE", label: "Classes 11 and 12, Science", color: "border-indigo-200 hover:border-indigo-400", rollCode: "SCI", years: [14, 15] },
  { slug: "commerce", name: "COMMERCE", label: "Classes 11 and 12, Commerce", color: "border-orange-200 hover:border-orange-400", rollCode: "COM", years: [14, 15] },
  { slug: "humanities", name: "HUMANITIES", label: "Classes 11 and 12, Humanities", color: "border-rose-200 hover:border-rose-400", rollCode: "HUM", years: [14, 15] },
];

export const DEFAULT_DEPARTMENTS: DepartmentDefaults[] = IS_SCHOOL
  ? SCHOOL_STAGES.map(({ years: _years, ...stage }) => stage)
  : COLLEGE_BRANCHES;
