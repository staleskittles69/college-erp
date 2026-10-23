import SectionMentor, { ISectionMentor } from "@/models/SectionMentor";
import GatePass from "@/models/GatePass";

export interface SectionKey {
  branch: string;
  year: number;
  section: string;
}

export function findSectionMentor(section: SectionKey) {
  return SectionMentor.findOne(section).lean<ISectionMentor>();
}

export function isMentorOf(teacherUserId: string, section: SectionKey) {
  return SectionMentor.exists({ teacherUserId, ...section }).then(Boolean);
}

export function sectionsMentoredBy(teacherUserId: string) {
  return SectionMentor.find({ teacherUserId }).lean<ISectionMentor[]>();
}

export async function setSectionMentor(section: SectionKey, teacher: { userId: unknown; name: string }) {
  await SectionMentor.findOneAndUpdate(section, { ...section, teacherUserId: teacher.userId, teacherName: teacher.name }, { upsert: true });
  // Requests still waiting for a mentor move to the new one.
  await GatePass.updateMany({ ...section, status: "pending_mentor" }, { mentorUserId: teacher.userId, mentorName: teacher.name });
}

export function clearSectionMentor(section: SectionKey) {
  return SectionMentor.deleteOne(section);
}

/** A teacher leaving: drop the sections they mentored. */
export function removeMentorships(teacherUserId: string) {
  return SectionMentor.deleteMany({ teacherUserId });
}
