import mongoose from "mongoose";
import Attendance from "@/models/Attendance";
import type { JwtPayload } from "@/lib/jwt";
import { IS_SCHOOL } from "@/shared/institution";
import { notifyUsers } from "@/server/notifications/notify";
import { parentIdsByStudent } from "@/server/parents/repository";
import { userName } from "@/server/users/repository";
import type { AttendanceMark } from "./repository";
import User from "@/models/User";

interface Slot {
  subject: string;
  date: Date;
  period: number;
}

/** Which of these students are already saved as absent for this register. */
export async function alreadyAbsent(studentIds: string[], slot: Slot): Promise<Set<string>> {
  const records = await Attendance.find({ studentId: { $in: studentIds }, ...slot, status: "absent" }).select("studentId").lean();
  return new Set(records.map((record) => record.studentId.toString()));
}

/** Tells the parents of students newly marked absent. */
export async function alertParentsOfAbsence(actor: JwtPayload, marks: AttendanceMark[], slot: Slot, absentBefore: Set<string>) {
  const absentees = marks.filter((mark) => mark.status === "absent" && !absentBefore.has(mark.studentId)).map((mark) => mark.studentId);
  const parentIds = await parentIdsByStudent(absentees);
  if (parentIds.size === 0) return;

  const day = slot.date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const students = await User.find({ _id: { $in: [...parentIds.keys()] } }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string }[]>();
  const actorName = await userName(actor.userId, "Staff");
  await Promise.all(
    students.map((student) =>
      notifyUsers({
        recipientUserIds: parentIds.get(student._id.toString()) ?? [],
        type: "absence_marked",
        actorUserId: actor.userId,
        actorName,
        title: `${student.name} was marked absent`,
        preview: IS_SCHOOL ? day : `${slot.subject}, period ${slot.period}, ${day}`,
        link: `/parents/attendance?child=${student._id.toString()}`,
      }),
    ),
  );
}
