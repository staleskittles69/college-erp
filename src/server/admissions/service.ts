import ApplicantModel, { type IApplicant } from "@/models/Applicant";
import Student from "@/models/Student";
import { generateRandomPassword } from "@/lib/auth";
import { yearLabel } from "@/lib/academics";
import { STATUS_LABELS, type Applicant, type ApplicantDetails, type ApplicantStatus } from "@/lib/admissions";
import type { JwtPayload } from "@/lib/jwt";
import { yearName } from "@/lib/terms";
import { collegeDateISO, escapeRegex } from "@/lib/utils";
import { academicStartYear } from "@/lib/utils/rollNumber";
import { IS_SCHOOL } from "@/shared/institution";
import { logAudit } from "@/server/audit/log";
import { badRequest, conflict, notFound } from "@/server/http/errors";
import { addStudent } from "@/server/students/service";
import { userName } from "@/server/users/repository";

// Schools: the office records an enquiry, moves it along, then admits the child as a student.

const requireSchool = () => {
  if (!IS_SCHOOL) throw notFound("Not available");
};
const LOCKED = "This child has already been admitted";

function serialize(doc: IApplicant): Applicant {
  const { _id, createdAt, notes, studentUserId, section, ...rest } = doc;
  const { name, dob, gender, branch, year, academicYear, previousSchool, relation, parentName, parentPhone, parentEmail, address, status, documents } = rest;
  return {
    id: String(_id),
    ...{ name, dob, gender, branch, year, academicYear, previousSchool, relation, parentName, parentPhone, parentEmail, address, status, documents },
    notes: notes.map((note) => ({ text: note.text, by: note.by, at: note.at.toISOString() })),
    createdAt: createdAt.toISOString(),
    student: studentUserId ? { userId: String(studentUserId), section: section ?? "" } : null,
  };
}

function checkYear(academicYear: number) {
  const now = academicStartYear();
  if (academicYear !== now && academicYear !== now + 1) throw badRequest("Choose this school year or the next one");
}

export async function listApplicants() {
  requireSchool();
  const from = academicStartYear() - 1;
  const applicants = await ApplicantModel.find({ academicYear: { $gte: from } }).sort({ createdAt: -1 }).limit(1000).lean<IApplicant[]>();
  return applicants.map(serialize);
}

export async function createApplicant(actor: JwtPayload, details: ApplicantDetails) {
  requireSchool();
  checkYear(details.academicYear);
  const same = await ApplicantModel.exists({
    name: { $regex: `^${escapeRegex(details.name)}$`, $options: "i" },
    parentPhone: details.parentPhone,
    academicYear: details.academicYear,
  });
  if (same) throw conflict(`${details.name} is already on the list with this phone number`);
  const doc = await ApplicantModel.create(details);
  await logAudit(actor, "create", "Applicant", `Added an admission enquiry for ${details.name} (${yearLabel(details.year)}, ${yearName(details.academicYear)})`, String(doc._id));
  return serialize(doc.toObject());
}

export async function updateApplicant(
  actor: JwtPayload,
  id: string,
  changes: { status?: Exclude<ApplicantStatus, "admitted">; documents?: string[]; note?: string; details?: ApplicantDetails },
) {
  requireSchool();
  const { status, documents, note, details } = changes;
  if (details) checkYear(details.academicYear);
  const update: Record<string, unknown> = { $set: { ...details, ...(status && { status }), ...(documents && { documents }) } };
  if (note) update.$push = { notes: { text: note, by: await userName(actor.userId, "Admin"), at: new Date() } };
  const doc = await ApplicantModel.findOneAndUpdate({ _id: id, status: { $ne: "admitted" } }, update, { returnDocument: "after" }).lean<IApplicant>();
  if (!doc) throw (await ApplicantModel.exists({ _id: id })) ? conflict(LOCKED) : notFound("Applicant not found");
  if (status) await logAudit(actor, "update", "Applicant", `Moved ${doc.name}'s admission to ${STATUS_LABELS[status]}`, id);
  return serialize(doc);
}

export async function removeApplicant(actor: JwtPayload, id: string) {
  requireSchool();
  const doc = await ApplicantModel.findOneAndDelete({ _id: id, status: { $ne: "admitted" } }).lean<IApplicant>();
  if (!doc) throw (await ApplicantModel.exists({ _id: id })) ? conflict(LOCKED) : notFound("Applicant not found");
  await logAudit(actor, "delete", "Applicant", `Deleted the admission record of ${doc.name}`, id);
  return { success: true };
}

/** The family's contact details, in the fields the student record uses. */
function familyFields(doc: IApplicant) {
  const { relation, parentName, parentPhone, parentEmail, address } = doc;
  if (relation === "Guardian") return { guardianDetails: { name: parentName, mobile: parentPhone, address } };
  const who = relation === "Father" ? "father" : "mother";
  return {
    parentDetails: { [`${who}Name`]: parentName, [`${who}MobileNo`]: parentPhone, [`${who}Email`]: parentEmail, correspondenceAddress: address },
  };
}

/** Turns an offer into a student. Marking it admitted comes first, so two clicks can't make two students. */
export async function admitApplicant(actor: JwtPayload, id: string, section: string) {
  requireSchool();
  const doc = await ApplicantModel.findOneAndUpdate({ _id: id, status: "offered" }, { $set: { status: "admitted" } }).lean<IApplicant>();
  if (!doc) {
    const existing = await ApplicantModel.findById(id).lean<IApplicant>();
    if (!existing) throw notFound("Applicant not found");
    throw conflict(existing.status === "admitted" ? LOCKED : "Move this child to Offered first");
  }

  const password = generateRandomPassword();
  let student: Awaited<ReturnType<typeof addStudent>>;
  try {
    student = await addStudent(actor, {
      name: doc.name,
      password,
      branch: doc.branch,
      semester: doc.year * 2 - 1,
      section,
      // An old offer accepted after April joins the year that's running.
      academicYear: Math.max(doc.academicYear, academicStartYear()),
    });
  } catch (error) {
    await ApplicantModel.updateOne({ _id: id }, { $set: { status: "offered" } });
    throw error;
  }

  await ApplicantModel.updateOne({ _id: id }, { $set: { studentUserId: student.userId, section: student.section } });
  await Student.updateOne(
    { userId: student.userId },
    { $set: { personalDetails: { gender: doc.gender, dob: doc.dob, lastStudied: doc.previousSchool, joiningDate: collegeDateISO(new Date()) }, ...familyFields(doc) } },
  );
  await logAudit(actor, "update", "Applicant", `Admitted ${doc.name} to ${yearLabel(doc.year)}, ${student.section} as ${student.rollNo}`, id);
  return { userId: student.userId, rollNo: student.rollNo, email: student.email, section: student.section, plainPassword: password };
}
