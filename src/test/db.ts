import crypto from "crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";

/**
 * Connects this test file to its own empty database (so files can run in parallel), empties it
 * before every test, and drops it afterwards. Code under test calls connectDB() as usual — it
 * finds this connection already in place.
 */
export function setupTestDatabase() {
  const dbName = `test-${crypto.randomBytes(6).toString("hex")}`;

  beforeAll(async () => {
    await mongoose.connect(inject("mongoUri"), { dbName });
    // Fill in the cache object db.ts already holds (or will create), rather than replacing it.
    global.mongoose ??= { conn: null, promise: null };
    Object.assign(global.mongoose, { conn: mongoose, promise: Promise.resolve(mongoose) });
    // Build unique indexes up front, so tests see the same duplicate-key errors production does.
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  });

  beforeEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}
