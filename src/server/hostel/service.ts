import mongoose from "mongoose";
import HostelRoom, { IHostelRoom } from "@/models/HostelRoom";
import HostelBooking, { IHostelBooking } from "@/models/HostelBooking";
import type { JwtPayload } from "@/lib/jwt";
import { HOSTEL_TYPES, HostelGender, hostelFeeFor, hostelTypeLabel, normalizeGender } from "@/lib/hostelTransport";
import { toIdString } from "@/lib/utils";
import { logAudit } from "@/server/audit/log";
import { getFeeSettings, hostelDueDescription, syncDue } from "@/server/fees/dues";
import { findStudentDoc, rollNumbersFor } from "@/server/students/repository";
import { HttpError, badRequest, conflict, notFound } from "@/server/http/errors";
import { serializeRoom } from "./repository";

// Hostel rooms (admin) and bed booking (students). Booking a type picks the room automatically and
// keeps HostelRoom.occupiedBeds in step; every booking change re-syncs the student's hostel fee due.

type OccupantUser = { _id: mongoose.Types.ObjectId; name?: string; branch?: string; year?: number; section?: string };
const releaseBed = (roomId: unknown) => HostelRoom.updateOne({ _id: roomId, occupiedBeds: { $gt: 0 } }, { $inc: { occupiedBeds: -1 } });

// ---------- admin ----------

export async function listRooms(filter: { block?: string; gender?: HostelGender }) {
  const rooms = await HostelRoom.find(filter).sort({ block: 1, roomNumber: 1 }).lean<IHostelRoom[]>();
  return rooms.map(serializeRoom);
}

/** Creates rooms `numbers` in a block; ones that already exist are skipped. A block holds one gender only. */
export async function addRooms(actor: JwtPayload, input: { block: string; gender: HostelGender; sharing: 2 | 3; ac: boolean; numbers: string[] }) {
  const { block, gender, sharing, ac, numbers } = input;
  if (await HostelRoom.exists({ block, gender: { $ne: gender } })) {
    throw badRequest(`Block ${block} is already a ${gender === "boys" ? "girls'" : "boys'"} block`);
  }
  const existing = await HostelRoom.find({ block, roomNumber: { $in: numbers } }).select("roomNumber").lean<{ roomNumber: string }[]>();
  const taken = new Set(existing.map((room) => room.roomNumber));
  const toCreate = numbers.filter((number) => !taken.has(number));
  if (toCreate.length === 0) throw badRequest("All of those rooms already exist");

  await HostelRoom.insertMany(toCreate.map((roomNumber) => ({ block, roomNumber, gender, sharing, ac })));
  await logAudit(
    actor,
    "create",
    "HostelRoom",
    `Added ${toCreate.length} ${hostelTypeLabel(sharing, ac)} room(s) to Block ${block} (${gender}): ${toCreate[0]}–${toCreate[toCreate.length - 1]}`
  );
  return { created: toCreate.length, skipped: taken.size };
}

/** The room plus the students living in it. */
export async function roomWithOccupants(id: string) {
  const room = await HostelRoom.findById(id).lean<IHostelRoom>();
  if (!room) throw notFound("Room not found");
  const bookings = await HostelBooking.find({ roomId: id }).populate("userId", "name branch year section").lean<Array<Omit<IHostelBooking, "userId"> & { userId: OccupantUser | null }>>();
  const rolls = await rollNumbersFor(bookings.flatMap((booking) => (booking.userId ? [booking.userId._id] : [])));
  return {
    ...serializeRoom(room),
    occupants: bookings.map((booking) => {
      const user = booking.userId;
      return {
        id: toIdString(booking._id),
        name: user?.name ?? "Unknown",
        rollNumber: user ? rolls.get(user._id.toString()) ?? "" : "",
        className: user ? `${user.branch ?? ""} Y${user.year ?? ""} ${user.section ?? ""}`.trim() : "",
      };
    }),
  };
}

/**
 * An empty room can be changed freely. Once students live in it only switching it on/off is
 * allowed, so a booking never points at a room of a different type or gender.
 */
export async function updateRoom(actor: JwtPayload, id: string, changes: { sharing?: 2 | 3; ac?: boolean; gender?: HostelGender; active?: boolean }) {
  const room = await HostelRoom.findById(id).lean<IHostelRoom>();
  if (!room) throw notFound("Room not found");
  const changesType = (["sharing", "ac", "gender"] as const).some((key) => changes[key] !== undefined && changes[key] !== room[key]);
  if (changesType && room.occupiedBeds > 0) throw badRequest("Students live in this room, so only its on/off status can change");

  const updated = (await HostelRoom.findByIdAndUpdate(id, changes, { returnDocument: "after" }).lean<IHostelRoom>())!;
  await logAudit(
    actor,
    "update",
    "HostelRoom",
    `Updated Block ${updated.block} Room ${updated.roomNumber} (${hostelTypeLabel(updated.sharing, updated.ac)}, ${updated.gender}, ${updated.active ? "on" : "off"})`,
    id
  );
  return serializeRoom(updated);
}

export async function deleteRoom(actor: JwtPayload, id: string) {
  if (await HostelBooking.exists({ roomId: id })) throw badRequest("Students live in this room. Switch it off instead.");
  const deleted = await HostelRoom.findByIdAndDelete(id).lean<IHostelRoom>();
  if (!deleted) throw notFound("Room not found");
  await logAudit(actor, "delete", "HostelRoom", `Deleted Block ${deleted.block} Room ${deleted.roomNumber}`, id);
  return { success: true };
}

// ---------- student ----------

async function profileGender(userId: string): Promise<HostelGender | null> {
  return normalizeGender((await findStudentDoc(userId))?.personalDetails?.gender);
}

/**
 * Room types with prices and free beds (in rooms of the student's gender), plus their current room.
 * When gender isn't on the profile or an earlier booking, `requestedGender` (the student's pick) is used.
 */
export async function hostelOptions(userId: string, requestedGender: string | null) {
  const [settings, booking, genderOnFile] = await Promise.all([
    getFeeSettings(),
    HostelBooking.findOne({ userId }).lean<IHostelBooking>(),
    profileGender(userId),
  ]);
  const lockedGender = genderOnFile ?? booking?.gender ?? null;
  const gender = lockedGender ?? normalizeGender(requestedGender);

  const freeBeds = new Map<string, number>();
  if (gender) {
    const groups = await HostelRoom.aggregate<{ _id: { sharing: number; ac: boolean }; free: number }>([
      { $match: { gender, active: true } },
      { $group: { _id: { sharing: "$sharing", ac: "$ac" }, free: { $sum: { $max: [0, { $subtract: ["$sharing", "$occupiedBeds"] }] } } } },
    ]);
    for (const group of groups) freeBeds.set(`${group._id.sharing}-${group._id.ac}`, group.free);
  }

  const room = booking ? await HostelRoom.findById(booking.roomId).lean<IHostelRoom>() : null;
  return {
    gender,
    genderLocked: Boolean(lockedGender),
    options: HOSTEL_TYPES.map((type) => ({
      sharing: type.sharing,
      ac: type.ac,
      label: hostelTypeLabel(type.sharing, type.ac),
      fee: hostelFeeFor(settings.hostelFees, type.sharing, type.ac),
      bedsLeft: gender ? freeBeds.get(`${type.sharing}-${type.ac}`) ?? 0 : null,
    })),
    booking:
      booking && room
        ? {
            block: room.block,
            roomNumber: room.roomNumber,
            sharing: booking.sharing,
            ac: booking.ac,
            label: hostelTypeLabel(booking.sharing, booking.ac),
            fee: booking.fee,
            occupiedBeds: room.occupiedBeds,
          }
        : null,
    dueDate: settings.hostelDueDate ?? null,
  };
}

/** Books a bed of the chosen type, or switches type. The room is picked automatically. */
export async function bookHostel(userId: string, choice: { sharing: 2 | 3; ac: boolean; gender?: string | null }) {
  const [existing, genderOnFile, settings] = await Promise.all([
    HostelBooking.findOne({ userId }).lean<IHostelBooking>(),
    profileGender(userId),
    getFeeSettings(),
  ]);
  // Gender on the profile always wins; a student only picks it themselves when it's missing.
  const gender = genderOnFile ?? existing?.gender ?? normalizeGender(choice.gender);
  if (!gender) throw badRequest("Choose Boys' or Girls' hostel first");
  const { sharing, ac } = choice;
  if (existing && existing.sharing === sharing && existing.ac === ac) throw badRequest("You already have this room type");

  const fee = hostelFeeFor(settings.hostelFees, sharing, ac);
  if (fee <= 0) throw badRequest("Hostel fees haven't been set yet. Please check back later.");

  // Take a bed in the first room of this type with space (atomic, so two students can't take the
  // last bed), and only then free the old bed. If nothing is free, the current room stays.
  const room = await HostelRoom.findOneAndUpdate(
    { gender, sharing, ac, active: true, $expr: { $lt: ["$occupiedBeds", "$sharing"] } },
    { $inc: { occupiedBeds: 1 } },
    { sort: { block: 1, roomNumber: 1 }, returnDocument: "after" }
  ).lean<IHostelRoom>();
  if (!room) throw conflict("No beds left in this room type");

  // Only save if the booking is still the one read above. If another request (e.g. a second tab)
  // changed it in between, give the bed back instead of leaving the bed count out of step.
  let saved = false;
  try {
    if (existing) {
      saved = (await HostelBooking.updateOne({ _id: existing._id, roomId: existing.roomId }, { roomId: room._id, gender, sharing, ac, fee })).matchedCount === 1;
    } else {
      await HostelBooking.create({ userId, roomId: room._id, gender, sharing, ac, fee });
      saved = true;
    }
  } catch (error) {
    // 11000 = a booking was just created in another tab; the !saved branch below gives the claim back.
    if ((error as { code?: number }).code !== 11000) {
      await releaseBed(room._id);
      throw error;
    }
  }
  if (!saved) {
    await releaseBed(room._id);
    throw new HttpError(409, "Your booking just changed. Please refresh and try again.");
  }
  if (existing) await releaseBed(existing.roomId);

  await syncDue(userId, "hostel", fee, hostelDueDescription(hostelTypeLabel(sharing, ac), room.block, room.roomNumber));
  return { success: true, block: room.block, roomNumber: room.roomNumber };
}

export async function leaveHostel(userId: string) {
  const booking = await HostelBooking.findOneAndDelete({ userId }).lean<IHostelBooking>();
  if (!booking) throw notFound("You don't have a hostel room");
  await releaseBed(booking.roomId);
  await syncDue(userId, "hostel", 0, "Hostel fee");
  return { success: true };
}
