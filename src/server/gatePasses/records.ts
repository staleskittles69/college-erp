import mongoose from "mongoose";
import GatePass, { IGatePass, IGatePassDecision } from "@/models/GatePass";
import SectionMentor, { ISectionMentor } from "@/models/SectionMentor";
import Student, { IStudent } from "@/models/Student";
import User from "@/models/User";
import { displayStatus, GatePassDecisionItem, GatePassItem, ParentContact, passWindow } from "@/lib/gatePass";

// Callers must have already run connectDB() before using anything in this file.

function serializeDecision(decision?: IGatePassDecision): GatePassDecisionItem | null {
  if (!decision) return null;
  return {
    approved: decision.approved,
    name: decision.name,
    at: decision.at.toISOString(),
    note: decision.note ?? "",
    parentConfirmed: decision.parentConfirmed ?? false,
    skippedMentor: decision.skippedMentor ?? false,
  };
}

export function serializeGatePass(pass: IGatePass, now: Date = new Date()): GatePassItem {
  const { opensAt, closesAt } = passWindow(pass.date, pass.leaveTime);
  return {
    _id: pass._id.toString(),
    userId: pass.userId.toString(),
    rollNo: pass.rollNo,
    studentName: pass.studentName,
    branch: pass.branch,
    year: pass.year,
    section: pass.section,
    date: pass.date,
    leaveTime: pass.leaveTime,
    reason: pass.reason,
    status: displayStatus(pass, now),
    source: pass.source,
    mentorName: pass.mentorName ?? null,
    mentorDecision: serializeDecision(pass.mentorDecision),
    adminDecision: serializeDecision(pass.adminDecision),
    opensAt: opensAt.toISOString(),
    closesAt: closesAt.toISOString(),
    createdAt: pass.createdAt.toISOString(),
  };
}

export async function getSectionMentor(branch: string, year: number, section: string) {
  return SectionMentor.findOne({ branch, year, section }).lean<ISectionMentor>();
}

export async function isSectionMentor(teacherUserId: string, pass: Pick<IGatePass, "branch" | "year" | "section">) {
  return Boolean(
    await SectionMentor.exists({ teacherUserId, branch: pass.branch, year: pass.year, section: pass.section })
  );
}

export async function adminUserIds(): Promise<string[]> {
  const admins = await User.find({ role: "admin" }).select("_id").lean<Array<{ _id: mongoose.Types.ObjectId }>>();
  return admins.map((admin) => admin._id.toString());
}

// Phone numbers to call before approving, keyed by the student's User id. Empty when none are on file.
export async function parentContacts(userIds: string[]): Promise<Map<string, ParentContact[]>> {
  const students = await Student.find({ userId: { $in: userIds } })
    .select("userId parentDetails guardianDetails")
    .lean<Array<Pick<IStudent, "userId" | "parentDetails" | "guardianDetails">>>();

  const byUser = new Map<string, ParentContact[]>();
  for (const student of students) {
    const parent = student.parentDetails ?? {};
    const guardian = student.guardianDetails ?? {};
    const candidates: Array<ParentContact | null> = [
      parent.fatherMobileNo ? { label: "Father", name: parent.fatherName, phone: parent.fatherMobileNo } : null,
      parent.motherMobileNo ? { label: "Mother", name: parent.motherName, phone: parent.motherMobileNo } : null,
      parent.phoneNo ? { label: "Home", phone: parent.phoneNo } : null,
      guardian.mobile || guardian.phone
        ? { label: "Guardian", name: guardian.name, phone: (guardian.mobile || guardian.phone) as string }
        : null,
    ];
    // The same number is often typed into more than one field.
    const seen = new Set<string>();
    byUser.set(
      student.userId.toString(),
      candidates.filter((contact): contact is ParentContact => {
        if (!contact || seen.has(contact.phone)) return false;
        seen.add(contact.phone);
        return true;
      })
    );
  }
  return byUser;
}

// How many approved passes each student has had this month (college time), keyed by User id.
export async function approvedThisMonth(userIds: string[], today: string): Promise<Map<string, number>> {
  const counts = await GatePass.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
    {
      $match: {
        userId: { $in: userIds.map((id) => new mongoose.Types.ObjectId(id)) },
        status: "approved",
        date: { $gte: `${today.slice(0, 7)}-01`, $lte: today },
      },
    },
    { $group: { _id: "$userId", count: { $sum: 1 } } },
  ]);
  return new Map(counts.map((entry) => [entry._id.toString(), entry.count]));
}
