import mongoose from "mongoose";
import FeeDue, { IFeeDue } from "@/models/FeeDue";
import FeeSettings, { IFeeSettings } from "@/models/FeeSettings";
import TransportBooking from "@/models/TransportBooking";
import HostelBooking from "@/models/HostelBooking";
import type { JwtPayload } from "@/lib/jwt";
import { dueStatus, formatRupees } from "@/lib/hostelTransport";
import { collegeDateISO, toIdString } from "@/lib/utils";
import { logAudit } from "@/server/audit/log";
import { findStudentDoc, rollNumbersFor, studentUserIdsMatching } from "@/server/students/repository";
import { badRequest, notFound } from "@/server/http/errors";
import { getFeeSettings, resyncFromBooking } from "./dues";

// Hostel and transport fees. Dues are created by bookings (see dues.ts → syncDue); payment happens
// at the accounts office, where an admin ticks a due as paid.

const ADMIN_LIST_LIMIT = 200;
const toDay = (date: Date | null | undefined) => (date ? new Date(date).toISOString().slice(0, 10) : null);
type DueUser = { _id: mongoose.Types.ObjectId; name?: string; branch?: string; year?: number; section?: string };

/** Dues across all students, filtered, with the college-wide pending total. */
export async function adminDues(query: { status?: "pending" | "paid"; type?: "hostel" | "transport"; search?: string }) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.type) filter.type = query.type;
  if (query.search) filter.userId = { $in: await studentUserIdsMatching(query.search) };

  const [dues, pending] = await Promise.all([
    FeeDue.find(filter)
      .sort(query.status === "paid" ? { paidAt: -1 } : { createdAt: -1 })
      .limit(ADMIN_LIST_LIMIT)
      .populate("userId", "name branch year section")
      .lean<(Omit<IFeeDue, "userId"> & { userId: DueUser | null })[]>(),
    FeeDue.aggregate<{ total: number; count: number }>([
      { $match: { status: "pending" } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
  ]);
  const rolls = await rollNumbersFor(dues.flatMap((due) => (due.userId ? [due.userId._id] : [])));

  return {
    dues: dues.map((due) => ({
      id: toIdString(due._id),
      type: due.type,
      description: due.description,
      amount: due.amount,
      status: due.status,
      createdAt: due.createdAt,
      paidAt: due.paidAt ?? null,
      studentName: due.userId?.name ?? "Unknown",
      rollNumber: due.userId ? rolls.get(due.userId._id.toString()) ?? "" : "",
      className: due.userId ? `${due.userId.branch ?? ""} Y${due.userId.year ?? ""} ${due.userId.section ?? ""}`.trim() : "",
    })),
    limited: dues.length === ADMIN_LIST_LIMIT,
    pendingTotal: pending[0]?.total ?? 0,
    pendingCount: pending[0]?.count ?? 0,
  };
}

/**
 * "paid" ticks a due as paid at the accounts office. "pending" undoes a mistaken tick; the
 * student's dues are then recalculated from what they currently have booked.
 */
export async function setDueStatus(actor: JwtPayload, id: string, status: "paid" | "pending") {
  const due = await FeeDue.findById(id).lean<IFeeDue>();
  if (!due) throw notFound("Due not found");
  if (due.status === status) throw badRequest(`Already marked ${status}`);

  const userId = due.userId.toString();
  if (status === "paid") {
    await FeeDue.updateOne({ _id: id }, { status: "paid", paidAt: new Date(), markedBy: actor.userId });
  } else {
    await FeeDue.updateOne({ _id: id }, { status: "pending", $unset: { paidAt: 1, markedBy: 1 } });
    await resyncFromBooking(userId, due.type);
  }

  const student = await findStudentDoc(userId);
  await logAudit(
    actor,
    "update",
    "FeeDue",
    `${status === "paid" ? "Marked paid" : "Undid payment for"}: ${due.type} fee ${formatRupees(due.amount)} — ${student?.name ?? "Unknown"} (${student?.rollNo ?? "?"})`,
    id
  );
  return { success: true };
}

function serializeSettings(settings: IFeeSettings) {
  return {
    hostelFees: {
      twoAc: settings.hostelFees?.twoAc ?? 0,
      twoNonAc: settings.hostelFees?.twoNonAc ?? 0,
      threeAc: settings.hostelFees?.threeAc ?? 0,
      threeNonAc: settings.hostelFees?.threeNonAc ?? 0,
    },
    hostelDueDate: toDay(settings.hostelDueDate),
    transportDueDate: toDay(settings.transportDueDate),
  };
}

export async function feeSettings() {
  return serializeSettings(await getFeeSettings());
}

/**
 * Updates hostel prices and/or due dates (only the fields given). New prices apply to new bookings;
 * students already booked keep the price they booked at.
 */
export async function updateFeeSettings(
  actor: JwtPayload,
  changes: { hostelFees?: Record<"twoAc" | "twoNonAc" | "threeAc" | "threeNonAc", number>; hostelDueDate?: Date | null; transportDueDate?: Date | null }
) {
  const update: Record<string, number | Date | null> = {};
  for (const [key, value] of Object.entries(changes.hostelFees ?? {})) update[`hostelFees.${key}`] = value;
  if (changes.hostelDueDate !== undefined) update.hostelDueDate = changes.hostelDueDate;
  if (changes.transportDueDate !== undefined) update.transportDueDate = changes.transportDueDate;
  if (Object.keys(update).length === 0) throw badRequest("Nothing to update");

  const current = await getFeeSettings();
  const saved = await FeeSettings.findByIdAndUpdate(current._id, { $set: update }, { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }).lean<IFeeSettings>();
  await logAudit(actor, "update", "FeeSettings", `Updated ${changes.hostelFees ? "hostel fees" : "due dates"}`);
  return serializeSettings(saved ?? current);
}

/** The student's own dues, with overdue status and whether they're owed a refund. Read-only. */
export async function myDues(userId: string) {
  const [dues, settings, transport, hostel] = await Promise.all([
    FeeDue.find({ userId }).sort({ status: -1, createdAt: -1 }).lean<IFeeDue[]>(), // unpaid ("pending") before "paid"
    getFeeSettings(),
    TransportBooking.findOne({ userId }).select("fee").lean<{ fee: number }>(),
    HostelBooking.findOne({ userId }).select("fee").lean<{ fee: number }>(),
  ]);

  const today = new Date(collegeDateISO()); // dueStatus compares UTC calendar days
  const dueDates = { hostel: settings.hostelDueDate ?? null, transport: settings.transportDueDate ?? null };

  // Paid more than the current booking costs (moved to something cheaper, or cancelled, after
  // paying)? Then the student is owed money back, which the accounts office handles.
  const paidByType = { hostel: 0, transport: 0 };
  for (const due of dues) if (due.status === "paid") paidByType[due.type] += due.amount;

  return {
    dues: dues.map((due) => ({
      id: toIdString(due._id),
      type: due.type,
      description: due.description,
      amount: due.amount,
      dueDate: dueDates[due.type],
      status: due.status === "paid" ? "paid" : dueStatus(due.amount, dueDates[due.type], today),
      paidAt: due.paidAt ?? null,
    })),
    totalPending: dues.filter((due) => due.status === "pending").reduce((sum, due) => sum + due.amount, 0),
    refundDue: paidByType.hostel > (hostel?.fee ?? 0) || paidByType.transport > (transport?.fee ?? 0),
  };
}
