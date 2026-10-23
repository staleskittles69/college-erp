import { describe, expect, it } from "vitest";
import BusRoute from "@/models/BusRoute";
import HostelRoom from "@/models/HostelRoom";
import FeeDue from "@/models/FeeDue";
import FeeSettings from "@/models/FeeSettings";
import Student from "@/models/Student";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent } from "@/test/api";
import { GET as transportOptions, PUT as bookBus, DELETE as cancelBus } from "@/app/api/students/me/transport/route";
import { PUT as bookBed } from "@/app/api/students/me/hostel/route";
import { GET as myFees } from "@/app/api/students/me/fees/route";
import { PATCH as markDue } from "@/app/api/admin/fees/[id]/route";
import { POST as addRooms } from "@/app/api/admin/hostel/rooms/route";

setupTestDatabase();

describe("transport booking", () => {
  it("claims a seat, creates the fee due, and gives both back on cancel", async () => {
    const route = await BusRoute.create({ routeNumber: "7", name: "City", stops: [{ name: "Gate", pickupTime: "7:30 AM" }], annualFee: 12000, capacity: 1 });
    const { user } = await createStudent();
    const cookie = await cookieFor(user);

    const booked = await call(bookBus, { method: "PUT", cookie, body: { routeId: route._id.toString(), stopName: "Gate" } });
    expect(booked.status).toBe(200);
    expect((await BusRoute.findById(route._id).lean<{ bookedSeats: number }>())?.bookedSeats).toBe(1);
    expect(await FeeDue.countDocuments({ userId: user._id, type: "transport", status: "pending", amount: 12000 })).toBe(1);

    const { user: late } = await createStudent();
    const full = await call(bookBus, { method: "PUT", cookie: await cookieFor(late), body: { routeId: route._id.toString(), stopName: "Gate" } });
    expect(full.status).toBe(409);

    expect((await call(transportOptions, { cookie })).json.booking.routeNumber).toBe("7");
    await call(cancelBus, { method: "DELETE", cookie });
    expect((await BusRoute.findById(route._id).lean<{ bookedSeats: number }>())?.bookedSeats).toBe(0);
    expect(await FeeDue.countDocuments({ userId: user._id })).toBe(0);
  });
});

describe("hostel booking and fees", () => {
  it("books a bed by type, and an admin can tick the due as paid", async () => {
    const adminCookie = await cookieFor(await createAdmin());
    await FeeSettings.create({ hostelFees: { twoAc: 90000, twoNonAc: 70000, threeAc: 80000, threeNonAc: 60000 } });
    const added = await call(addRooms, { method: "POST", cookie: adminCookie, body: { block: "a", gender: "girls", from: "101", to: "102", sharing: 2, ac: true } });
    expect(added.json).toEqual({ created: 2, skipped: 0 });

    const { user } = await createStudent();
    await Student.updateOne({ userId: user._id }, { personalDetails: { gender: "Female" } });
    const cookie = await cookieFor(user);
    const booked = await call(bookBed, { method: "PUT", cookie, body: { sharing: 2, ac: true } });
    expect(booked.json).toMatchObject({ success: true, block: "A", roomNumber: "101" });
    expect((await HostelRoom.findOne({ roomNumber: "101" }).lean<{ occupiedBeds: number }>())?.occupiedBeds).toBe(1);

    const fees = await call(myFees, { cookie });
    expect(fees.json.totalPending).toBe(90000);
    const dueId = fees.json.dues[0].id;
    expect((await call(markDue, { method: "PATCH", cookie: adminCookie, params: { id: dueId }, body: { status: "paid" } })).status).toBe(200);
    expect((await call(myFees, { cookie })).json.totalPending).toBe(0);
    expect((await call(markDue, { method: "PATCH", cookie: adminCookie, params: { id: dueId }, body: { status: "paid" } })).json.error).toBe("Already marked paid");
  });
});
