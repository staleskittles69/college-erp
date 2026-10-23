import mongoose from "mongoose";
import LeaveRequest from "@/models/LeaveRequest";

export function isOnApprovedLeave(teacherId: mongoose.Types.ObjectId, day: Date) {
  return LeaveRequest.exists({ teacherId, status: "approved", fromDate: { $lte: day }, toDate: { $gte: day } }).then(Boolean);
}
