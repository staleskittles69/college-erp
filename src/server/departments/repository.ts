import Department, { IDepartment } from "@/models/Department";
import User from "@/models/User";
import Notice from "@/models/Notice";
import { DEFAULT_DEPARTMENTS } from "@/shared/departments";
import { IS_SCHOOL } from "@/shared/institution";
import type { DepartmentDTO } from "@/shared/types";

export function serializeDepartment(department: Pick<IDepartment, "slug" | "name" | "label" | "color" | "rollCode">): DepartmentDTO {
  return {
    slug: department.slug,
    name: department.name,
    label: department.label,
    color: department.color,
    rollCode: department.rollCode ?? null,
  };
}

export async function listDepartments(): Promise<DepartmentDTO[]> {
  const departments = await Department.find().sort({ name: 1 }).lean<IDepartment[]>();
  // Stages read youngest to oldest; branches read A to Z.
  if (IS_SCHOOL) departments.sort((first, second) => stageOrder(first.slug) - stageOrder(second.slug));
  return departments.map(serializeDepartment);
}

function stageOrder(slug: string) {
  return DEFAULT_DEPARTMENTS.findIndex((stage) => stage.slug === slug);
}

/**
 * Branch codes the college currently has. Falls back to the defaults on a fresh install, so the
 * portal works before departments are seeded.
 */
export async function knownBranches(): Promise<DepartmentDTO[]> {
  const departments = await listDepartments();
  return departments.length > 0 ? departments : DEFAULT_DEPARTMENTS.map(serializeDepartment);
}

export async function findDepartmentByBranch(branch: string) {
  return (await knownBranches()).find((department) => department.name === branch) ?? null;
}

export function departmentSlugExists(slug: string) {
  return Department.exists({ slug });
}

export async function createDepartment(input: Omit<DepartmentDTO, "rollCode"> & { rollCode?: string | null }) {
  return serializeDepartment(await Department.create({ ...input, rollCode: input.rollCode || undefined }));
}

export async function deleteDepartment(slug: string) {
  return (await Department.deleteOne({ slug })).deletedCount > 0;
}

/** Adds any default department that's missing (matched by slug); existing ones are left alone. */
export async function seedDefaultDepartments() {
  const result = await Department.bulkWrite(
    DEFAULT_DEPARTMENTS.map((department) => ({
      updateOne: { filter: { slug: department.slug }, update: { $setOnInsert: department }, upsert: true },
    }))
  );
  // Departments created before rollCode existed get the default code.
  await Promise.all(
    DEFAULT_DEPARTMENTS.map((department) =>
      Department.updateOne({ slug: department.slug, rollCode: { $exists: false } }, { $set: { rollCode: department.rollCode } })
    )
  );
  return result.upsertedCount;
}

/** Section names of one branch + year (from the students' User records), numerically ordered. */
export async function sectionsOf(branch: string, year: number, withCounts: boolean) {
  const match = { role: "student", branch, year, section: { $nin: [null, ""], $exists: true } };
  const rows: { section: string; count: number }[] = withCounts
    ? (await User.aggregate<{ _id: string; count: number }>([{ $match: match }, { $group: { _id: "$section", count: { $sum: 1 } } }])).map(
        (row) => ({ section: row._id, count: row.count })
      )
    : ((await User.distinct("section", match)) as string[]).map((section) => ({ section, count: 0 }));

  return rows.sort((rowA, rowB) => {
    const numA = parseInt(rowA.section.replace(/\D/g, ""), 10);
    const numB = parseInt(rowB.section.replace(/\D/g, ""), 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return rowA.section.localeCompare(rowB.section);
  });
}

/** Number of distinct sections per branch, keyed by lowercase branch code. */
export async function sectionCountByBranch() {
  const rows = await User.aggregate<{ _id: string | null; sections: number }>([
    { $match: { role: "student", section: { $nin: [null, ""] } } },
    { $group: { _id: { branch: "$branch", section: "$section" } } },
    { $group: { _id: "$_id.branch", sections: { $sum: 1 } } },
  ]);
  const counts: Record<string, number> = {};
  for (const row of rows) if (row._id) counts[row._id.toLowerCase()] = row.sections;
  return counts;
}

export async function collegeStats() {
  const [totalStudents, branchCounts, noticeCount, departments] = await Promise.all([
    User.countDocuments({ role: "student" }),
    User.aggregate<{ _id: string; count: number }>([
      { $match: { role: "student" } },
      { $group: { _id: "$branch", count: { $sum: 1 } } },
    ]),
    Notice.countDocuments(),
    knownBranches(),
  ]);
  const order = departments.map((department) => department.name);
  const branches = branchCounts
    .filter((row) => row._id)
    .map((row) => ({
      slug: row._id.toLowerCase(),
      name: row._id,
      label: departments.find((department) => department.name === row._id)?.label ?? row._id,
      students: row.count,
    }))
    .sort((a, b) => (order.indexOf(a.name) + 1 || Infinity) - (order.indexOf(b.name) + 1 || Infinity) || a.name.localeCompare(b.name));
  return { totalStudents, totalBranches: branches.length, noticeCount, branches };
}
