import crypto from "crypto";
import { MongoClient, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { checkRestore } from "./checkRestore";

let client: MongoClient;
let original: Db;
let restored: Db;
const run = crypto.randomBytes(6).toString("hex");

async function fill(db: Db) {
  await db.dropDatabase();
  await db.collection("users").createIndex({ email: 1 }, { unique: true });
  await db.collection("users").insertMany([{ email: "a@x.in" }, { email: "b@x.in" }]);
  await db.collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("studentinvoices").insertOne({ number: "INV-000003", entries: [{ number: "RCP-000007" }, { kind: "discount" }] });
  await db.collection<{ _id: string; value: number }>("financecounters").insertMany([
    { _id: "invoice", value: 3 },
    { _id: "receipt", value: 7 },
  ]);
}

beforeAll(async () => {
  client = await MongoClient.connect(inject("mongoUri"));
  original = client.db(`test-${run}-original`);
  restored = client.db(`test-${run}-restored`);
});
beforeEach(async () => {
  await Promise.all([fill(original), fill(restored)]);
});
afterAll(async () => {
  await Promise.all([original.dropDatabase(), restored.dropDatabase()]);
  await client.close();
});

describe("checkRestore", () => {
  it("passes an exact copy, ignoring records that expire by themselves", async () => {
    await original.collection("sessions").insertOne({ expiresAt: new Date(Date.now() + 3600_000) });
    expect(await checkRestore(original, restored)).toEqual({ problems: [], differences: [], collectionsChecked: 4 });
  });

  it("catches a counter behind receipts issued after the backup", async () => {
    await original.collection("studentinvoices").insertOne({ number: "INV-000004", entries: [{ number: "RCP-000009" }] });
    const { problems, differences } = await checkRestore(original, restored);
    expect(problems).toEqual([
      expect.stringContaining('"invoice" is at 3 but must be at least 4'),
      expect.stringContaining('"receipt" is at 7 but must be at least 9'),
    ]);
    expect(differences).toEqual(["studentinvoices: 2 records in the original, 1 in the restored copy"]);
  });

  it("catches missing counters, collections, records and index rules", async () => {
    await restored.collection("financecounters").deleteMany({});
    await restored.collection("users").drop();
    await restored.collection("users").createIndex({ email: 1 });
    await restored.collection("studentinvoices").drop();
    const { problems } = await checkRestore(original, restored);
    expect(problems).toEqual([
      expect.stringMatching(/^financecounters: empty/),
      expect.stringMatching(/^studentinvoices: missing/),
      expect.stringMatching(/^users: index .*unique/),
      expect.stringMatching(/^users: empty/),
      expect.stringContaining('"invoice" is at 0'),
      expect.stringContaining('"receipt" is at 0'),
    ]);
  });

  it("refuses an empty original, which would otherwise match anything", async () => {
    await original.dropDatabase();
    expect((await checkRestore(original, restored)).problems).toEqual(["The original database is empty. Check its address."]);
  });
});
