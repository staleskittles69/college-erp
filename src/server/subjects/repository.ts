import mongoose from "mongoose";
import Subject from "@/models/Subject";
import Teacher from "@/models/Teacher";

// Subjects belong to a department (Subject.department is the Department slug) and list the
// teachers (Teacher ids) who teach them. Attendance permissions match on the subject *name*.

type PopulatedTeacher = { _id: mongoose.Types.ObjectId; name: string; userId?: { email?: string } };
type SubjectDoc = { _id: mongoose.Types.ObjectId; name: string; department: string; teacherIds: mongoose.Types.ObjectId[] };

export async function listSubjects(department: string) {
  const subjects = await Subject.find({ department }).sort({ name: 1 }).lean<SubjectDoc[]>();
  return subjects.map((subject) => ({
    id: subject._id.toString(),
    name: subject.name,
    department: subject.department,
    teacherCount: subject.teacherIds.length,
  }));
}

export async function findSubjectWithTeachers(id: string) {
  const subject = await Subject.findById(id)
    .populate({ path: "teacherIds", select: "name userId", populate: { path: "userId", select: "email" } })
    .lean<Omit<SubjectDoc, "teacherIds"> & { teacherIds: PopulatedTeacher[] }>();
  if (!subject) return null;
  return {
    id: subject._id.toString(),
    name: subject.name,
    department: subject.department,
    teachers: subject.teacherIds.map((teacher) => ({ id: teacher._id.toString(), name: teacher.name, email: teacher.userId?.email ?? "" })),
  };
}

export function findSubject(id: string) {
  return Subject.findById(id).lean<SubjectDoc>();
}

export function subjectExists(department: string, name: string) {
  return Subject.exists({ department, name }).then(Boolean);
}

export async function createSubject(department: string, name: string) {
  const subject = await Subject.create({ name, department, teacherIds: [] });
  return { id: subject._id.toString(), name: subject.name, department: subject.department, teacherCount: 0 };
}

/** Adds or removes one teacher; returns false when there was nothing to change. */
export async function setTeacherOnSubject(id: string, teacherId: string, assigned: boolean) {
  const update = assigned ? { $addToSet: { teacherIds: teacherId } } : { $pull: { teacherIds: teacherId } };
  const filter = assigned ? { _id: id, teacherIds: { $ne: teacherId } } : { _id: id, teacherIds: teacherId };
  return (await Subject.updateOne(filter, update)).modifiedCount > 0;
}

export function deleteSubject(id: string) {
  return Subject.findByIdAndDelete(id).lean<SubjectDoc>();
}

export function teacherName(teacherId: string) {
  return Teacher.findById(teacherId).select("name").lean<{ name?: string }>().then((teacher) => teacher?.name);
}
