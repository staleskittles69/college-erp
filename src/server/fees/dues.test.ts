import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import FeeDue from "@/models/FeeDue";
import { setupTestDatabase } from "@/test/db";
import { syncDue } from "./dues";

setupTestDatabase();

const userId = new mongoose.Types.ObjectId().toString();
const pending = () => FeeDue.find({ userId, status: "pending" }).lean<Array<{ amount: number; description: string }>>();

describe("syncDue", () => {
  it("keeps one pending due for the current booking's fee", async () => {
    await syncDue(userId, "hostel", 70000, "Hostel fee — 2 Sharing Non-AC");
    await syncDue(userId, "hostel", 90000, "Hostel fee — 2 Sharing AC");
    expect((await pending()).map((due) => due.amount)).toEqual([90000]);
  });

  it("after a payment, an upgrade adds only the difference and a cancel removes what's pending", async () => {
    await FeeDue.create({ userId, type: "hostel", description: "Hostel fee", amount: 70000, status: "paid" });
    await syncDue(userId, "hostel", 90000, "Hostel fee — 2 Sharing AC");
    const [due] = await pending();
    expect(due.amount).toBe(20000);
    expect(due.description).toMatch(/balance after earlier payment/);

    await syncDue(userId, "hostel", 0, "Hostel fee");
    expect(await pending()).toEqual([]);
    expect(await FeeDue.countDocuments({ userId, status: "paid" })).toBe(1);
  });
});
