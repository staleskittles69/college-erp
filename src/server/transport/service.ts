import mongoose from "mongoose";
import BusRoute, { IBusRoute, IBusStop } from "@/models/BusRoute";
import TransportBooking, { ITransportBooking } from "@/models/TransportBooking";
import type { JwtPayload } from "@/lib/jwt";
import { toIdString } from "@/lib/utils";
import { logAudit } from "@/server/audit/log";
import { getFeeSettings, syncDue, transportDueDescription } from "@/server/fees/dues";
import { rollNumbersFor } from "@/server/students/repository";
import { HttpError, badRequest, conflict, notFound } from "@/server/http/errors";
import { cleanStops, serializeRoute } from "./repository";

// Bus routes (admin) and seat booking (students). Booking keeps BusRoute.bookedSeats in step, and
// every booking change re-syncs the student's transport fee due.

type PassengerUser = { _id: mongoose.Types.ObjectId; name?: string; branch?: string; year?: number; section?: string };
const releaseSeat = (routeId: unknown) => BusRoute.updateOne({ _id: routeId, bookedSeats: { $gt: 0 } }, { $inc: { bookedSeats: -1 } });

// ---------- admin ----------

export async function listRoutes() {
  return (await BusRoute.find().sort({ routeNumber: 1 }).lean<IBusRoute[]>()).map(serializeRoute);
}

export async function createRoute(actor: JwtPayload, input: { routeNumber: string; name: string; stops: IBusStop[]; annualFee: number; capacity: number }) {
  if (await BusRoute.exists({ routeNumber: input.routeNumber })) throw badRequest(`Route ${input.routeNumber} already exists`);
  const route = await BusRoute.create({ ...input, stops: cleanStops(input.stops) });
  await logAudit(actor, "create", "BusRoute", `Created bus route ${route.routeNumber} (${route.name})`, route._id.toString());
  return serializeRoute(route.toObject() as IBusRoute);
}

/** The route plus everyone booked on it, by stop. */
export async function routeWithPassengers(id: string) {
  const route = await BusRoute.findById(id).lean<IBusRoute>();
  if (!route) throw notFound("Route not found");
  const bookings = await TransportBooking.find({ routeId: id }).populate("userId", "name branch year section").lean<Array<Omit<ITransportBooking, "userId"> & { userId: PassengerUser | null }>>();
  const rolls = await rollNumbersFor(bookings.flatMap((booking) => (booking.userId ? [booking.userId._id] : [])));
  return {
    ...serializeRoute(route),
    passengers: bookings
      .map((booking) => {
        const user = booking.userId;
        return {
          id: toIdString(booking._id),
          name: user?.name ?? "Unknown",
          rollNumber: user ? rolls.get(user._id.toString()) ?? "" : "",
          className: user ? `${user.branch ?? ""} Y${user.year ?? ""} ${user.section ?? ""}`.trim() : "",
          stopName: booking.stopName,
        };
      })
      .sort((a, b) => a.stopName.localeCompare(b.stopName) || a.rollNumber.localeCompare(b.rollNumber)),
  };
}

/** Fee changes only apply to new bookings; existing students keep the fee they booked at. */
export async function updateRoute(
  actor: JwtPayload,
  id: string,
  changes: { routeNumber?: string; name?: string; stops?: IBusStop[]; annualFee?: number; capacity?: number; active?: boolean }
) {
  const route = await BusRoute.findById(id).lean<IBusRoute>();
  if (!route) throw notFound("Route not found");

  const update: Partial<IBusRoute> = { ...changes };
  if (changes.routeNumber !== undefined && changes.routeNumber !== route.routeNumber && (await BusRoute.exists({ routeNumber: changes.routeNumber }))) {
    throw badRequest(`Route ${changes.routeNumber} already exists`);
  }
  if (changes.stops !== undefined) {
    update.stops = cleanStops(changes.stops);
    // Don't strand anyone: a stop with students booked on it can't be removed.
    const kept = update.stops.map((stop) => stop.name);
    const stranded = await TransportBooking.find({ routeId: id, stopName: { $nin: kept } }).select("stopName").lean<{ stopName: string }[]>();
    if (stranded.length > 0) {
      const names = [...new Set(stranded.map((booking) => booking.stopName))].join(", ");
      throw badRequest(`Students are booked at ${names}. Keep that stop or move them first.`);
    }
  }
  if (changes.capacity !== undefined && changes.capacity < route.bookedSeats) {
    throw badRequest(`${route.bookedSeats} students are already booked, so seats can't go below that`);
  }

  const updated = (await BusRoute.findByIdAndUpdate(id, update, { returnDocument: "after" }).lean<IBusRoute>())!;
  await logAudit(actor, "update", "BusRoute", `Updated bus route ${updated.routeNumber} (${updated.name})`, id);
  return serializeRoute(updated);
}

export async function deleteRoute(actor: JwtPayload, id: string) {
  const booked = await TransportBooking.countDocuments({ routeId: id });
  if (booked > 0) {
    throw badRequest(`${booked} student${booked === 1 ? " is" : "s are"} booked on this route. Switch it off instead, or wait until they move.`);
  }
  const deleted = await BusRoute.findByIdAndDelete(id).lean<IBusRoute>();
  if (!deleted) throw notFound("Route not found");
  await logAudit(actor, "delete", "BusRoute", `Deleted bus route ${deleted.routeNumber} (${deleted.name})`, id);
  return { success: true };
}

// ---------- student ----------

/** Routes on offer plus the student's current booking. */
export async function transportOptions(userId: string) {
  const [routes, booking, settings] = await Promise.all([
    BusRoute.find({ active: true }).sort({ routeNumber: 1 }).lean<IBusRoute[]>(),
    TransportBooking.findOne({ userId }).lean<ITransportBooking>(),
    getFeeSettings(),
  ]);
  // The booked route may since have been switched off, so look it up directly rather than in `routes`.
  const route = booking ? await BusRoute.findById(booking.routeId).lean<IBusRoute>() : null;
  return {
    routes: routes.map((option) => ({
      id: toIdString(option._id),
      routeNumber: option.routeNumber,
      name: option.name,
      stops: option.stops,
      annualFee: option.annualFee,
      seatsLeft: Math.max(0, option.capacity - option.bookedSeats),
    })),
    booking:
      booking && route
        ? {
            routeId: toIdString(route._id),
            routeNumber: route.routeNumber,
            routeName: route.name,
            stopName: booking.stopName,
            pickupTime: route.stops.find((stop) => stop.name === booking.stopName)?.pickupTime ?? null,
            fee: booking.fee,
          }
        : null,
    dueDate: settings.transportDueDate ?? null,
  };
}

/** Books a seat, or switches route/stop. */
export async function bookTransport(userId: string, routeId: string, stopName: string) {
  const route = await BusRoute.findById(routeId).lean<IBusRoute>();
  if (!route || !route.active) throw notFound("This route isn't available");
  if (!route.stops.some((stop) => stop.name === stopName)) throw badRequest("That stop isn't on this route");

  const existing = await TransportBooking.findOne({ userId }).lean<ITransportBooking>();
  if (existing && toIdString(existing.routeId) === routeId) {
    // Only the stop changes: same seat, same fee.
    if (existing.stopName === stopName) throw badRequest("You're already booked on this stop");
    await TransportBooking.updateOne({ _id: existing._id }, { stopName });
    await syncDue(userId, "transport", existing.fee, transportDueDescription(route.routeNumber, route.name, stopName));
    return { success: true };
  }

  // Claim a seat on the new bus first (atomic, so two students can't take the last seat), and only
  // then let go of the old one. If the bus is full, the current booking stays as it is.
  const claimed = await BusRoute.findOneAndUpdate(
    { _id: routeId, active: true, $expr: { $lt: ["$bookedSeats", "$capacity"] } },
    { $inc: { bookedSeats: 1 } },
    { returnDocument: "after" }
  );
  if (!claimed) throw conflict("This bus is full");

  // Only save if the booking is still the one read above. If another request (e.g. a second tab)
  // changed it in between, give the seat back instead of leaving the seat count out of step.
  let saved = false;
  try {
    if (existing) {
      saved = (await TransportBooking.updateOne({ _id: existing._id, routeId: existing.routeId }, { routeId, stopName, fee: route.annualFee })).matchedCount === 1;
    } else {
      await TransportBooking.create({ userId, routeId, stopName, fee: route.annualFee });
      saved = true;
    }
  } catch (error) {
    // 11000 = a booking was just created in another tab; the !saved branch below gives the claim back.
    if ((error as { code?: number }).code !== 11000) {
      await releaseSeat(routeId);
      throw error;
    }
  }
  if (!saved) {
    await releaseSeat(routeId);
    throw new HttpError(409, "Your booking just changed. Please refresh and try again.");
  }
  if (existing) await releaseSeat(existing.routeId);

  await syncDue(userId, "transport", route.annualFee, transportDueDescription(route.routeNumber, route.name, stopName));
  return { success: true };
}

export async function cancelTransport(userId: string) {
  const booking = await TransportBooking.findOneAndDelete({ userId }).lean<ITransportBooking>();
  if (!booking) throw notFound("You don't have a bus booking");
  await releaseSeat(booking.routeId);
  await syncDue(userId, "transport", 0, "Bus fee");
  return { success: true };
}
