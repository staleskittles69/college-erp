/**
 * One-time fix: only needed if Student Fees was used before invoices had numbers. Gives old
 * invoices a number and moves their receipts into the invoice, keeping the receipt numbers.
 * The rules are in src/server/finance/upgrade.ts. Take a backup before applying.
 *
 * Dry run:  npx tsx scripts/upgrade-finance-records.ts
 * Apply:    npx tsx scripts/upgrade-finance-records.ts --apply
 * Uses MONGODB_URI from the environment, else from .env.local. Safe to re-run.
 */
import { config } from "dotenv";
import { resolve } from "path";
import mongoose from "mongoose";
import { upgradeFinanceRecords } from "@/server/finance/upgrade";

config({ path: resolve(process.cwd(), ".env.local") });

const MONGODB_URI = process.env.MONGODB_URI;
const APPLY = process.argv.includes("--apply");

if (!MONGODB_URI) {
  console.error("Error: MONGODB_URI not set (environment or .env.local)");
  process.exit(1);
}

async function main() {
  // A dry run must not even create indexes.
  await mongoose.connect(MONGODB_URI!, { autoIndex: APPLY, autoCreate: APPLY });
  console.log(`Database: ${mongoose.connection.db!.databaseName} (${APPLY ? "APPLY" : "dry run"})`);
  const { found, ready, receipts, problems } = await upgradeFinanceRecords(APPLY);
  console.log(`Old invoices: ${found}. ${APPLY ? "Upgraded" : "Ready to upgrade"}: ${ready}, with ${receipts} receipts.`);
  for (const problem of problems) console.log(`Skipped, needs a person to check: ${problem}`);
  if (!APPLY) console.log("\nDry run only — nothing changed. Re-run with --apply to write.");
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Upgrade failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect();
  process.exit(1);
});
