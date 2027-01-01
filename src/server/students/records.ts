import Applicant from "@/models/Applicant";
import Attendance from "@/models/Attendance";
import BusRoute from "@/models/BusRoute";
import FeeDue from "@/models/FeeDue";
import GatePass from "@/models/GatePass";
import HostelBooking, { IHostelBooking } from "@/models/HostelBooking";
import HostelRoom from "@/models/HostelRoom";
import Marks from "@/models/Marks";
import Notification from "@/models/Notification";
import ReportCard from "@/models/ReportCard";
import { unlinkChild } from "@/server/parents/repository";
import TransportBooking, { ITransportBooking } from "@/models/TransportBooking";

// Callers must have already run connectDB() before using anything in this file.

/**
 * Removes everything that belongs only to this student (`userId` is their User id), for when an
 * admin deletes them: their hostel bed and bus seat are given back, and their fee dues, attendance,
 * marks, report cards, gate passes and notifications are deleted, along with parent logins that have no other child. Shared records — queries, messages, forum
 * posts — and the audit and login history are kept. So are their Student Fees invoices and receipts:
 * those are the institution's money records, and carry the student's name and class themselves.
 */
export async function deleteStudentRecords(userId: string): Promise<void> {
  const [hostelBooking, transportBooking] = await Promise.all([
    HostelBooking.findOneAndDelete({ userId }).lean<IHostelBooking>(),
    TransportBooking.findOneAndDelete({ userId }).lean<ITransportBooking>(),
  ]);

  await Promise.all([
    hostelBooking &&
      HostelRoom.updateOne({ _id: hostelBooking.roomId, occupiedBeds: { $gt: 0 } }, { $inc: { occupiedBeds: -1 } }),
    transportBooking &&
      BusRoute.updateOne({ _id: transportBooking.routeId, bookedSeats: { $gt: 0 } }, { $inc: { bookedSeats: -1 } }),
    FeeDue.deleteMany({ userId }),
    Attendance.deleteMany({ studentId: userId }),
    Applicant.deleteMany({ studentUserId: userId }),
    Marks.deleteMany({ studentId: userId }),
    ReportCard.deleteMany({ studentId: userId }),
    GatePass.deleteMany({ userId }),
    Notification.deleteMany({ recipientUserId: userId }),
    unlinkChild(userId),
  ]);
}
