/**
 * One-time move: campus exits the admin logged on the old Student Permissions page
 * (`studentpermissions` collection) become approved emergency gate passes, so each student's
 * history still shows them. The old collection is dropped once everything is copied.
 *
 * Dry run:  npx tsx scripts/migrate-permissions-to-gatepass.ts
 * Apply:    npx tsx scripts/migrate-permissions-to-gatepass.ts --apply
 * Uses MONGODB_URI from the environment, else from .env.local. Safe to re-run.
 */
import { config } from "dotenv";
import { resolve } from "path";
import { randomBytes } from "crypto";
import mongoose from "mongoose";

config({ path: resolve(process.cwd(), ".env.local") });

const MONGODB_URI = process.env.MONGODB_URI;
const APPLY = process.argv.includes("--apply");
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

if (!MONGODB_URI) {
  console.error("Error: MONGODB_URI not set (environment or .env.local)");
  process.exit(1);
}

interface OldPermission {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  rollNo: string;
  studentName: string;
  reason?: string;
  grantedBy: mongoose.Types.ObjectId;
  grantedByName: string;
  createdAt: Date;
  updatedAt: Date;
}

async function main() {
  await mongoose.connect(MONGODB_URI!);
  const db = mongoose.connection.db!;
  console.log(`Database: ${db.databaseName} (${APPLY ? "APPLY" : "dry run"})`);

  const exists = (await db.listCollections({ name: "studentpermissions" }).toArray()).length > 0;
  if (!exists) {
    console.log("No studentpermissions collection: nothing to move.");
    await mongoose.disconnect();
    return;
  }

  const old = db.collection<OldPermission>("studentpermissions");
  const gatePasses = db.collection("gatepasses");
  const users = db.collection("users");
  const permissions = await old.find().toArray();
  console.log(`Old campus exits: ${permissions.length}`);

  const students = new Map(
    (await users.find({ _id: { $in: permissions.map((permission) => permission.userId) } })
      .project({ branch: 1, year: 1, section: 1 })
      .toArray()).map((user) => [user._id.toString(), user])
  );

  // The old entry's id is reused, so re-running never copies the same exit twice.
  const alreadyMoved = new Set(
    (await gatePasses.find({ _id: { $in: permissions.map((permission) => permission._id) } }).project({ _id: 1 }).toArray())
      .map((pass) => pass._id.toString())
  );
  const toMove = permissions.filter((permission) => !alreadyMoved.has(permission._id.toString()));
  console.log(`Already moved: ${alreadyMoved.size}, to move: ${toMove.length}`);

  if (!APPLY) {
    console.log("Dry run only. Re-run with --apply to move them and drop the old collection.");
    await mongoose.disconnect();
    return;
  }

  if (toMove.length > 0) {
    await gatePasses.insertMany(
      toMove.map((permission) => {
        const student = students.get(permission.userId.toString());
        const ist = new Date(permission.createdAt.getTime() + IST_OFFSET_MS).toISOString();
        return {
          _id: permission._id,
          userId: permission.userId,
          rollNo: permission.rollNo,
          studentName: permission.studentName,
          branch: student?.branch ?? "",
          year: student?.year ?? 0,
          section: student?.section ?? "",
          date: ist.slice(0, 10),
          leaveTime: ist.slice(11, 16),
          reason: permission.reason ?? "",
          status: "approved",
          source: "admin_direct",
          adminDecision: {
            approved: true,
            userId: permission.grantedBy,
            name: permission.grantedByName,
            at: permission.createdAt,
          },
          qrSecret: randomBytes(32).toString("base64url"),
          createdAt: permission.createdAt,
          updatedAt: permission.updatedAt,
        };
      })
    );
  }

  const copied = await gatePasses.countDocuments({ _id: { $in: permissions.map((permission) => permission._id) } });
  if (copied !== permissions.length) {
    console.error(`Only ${copied} of ${permissions.length} were found afterwards; keeping the old collection.`);
    process.exitCode = 1;
  } else {
    await old.drop();
    console.log(`Moved ${toMove.length}. Dropped studentpermissions.`);
  }
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
