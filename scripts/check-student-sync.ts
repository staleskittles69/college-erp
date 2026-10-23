/**
 * Read-only check that every student's User and Student documents agree (name, branch, section,
 * and year vs. semester), and that neither exists without the other. Changes nothing.
 * Run: npm run scripts:check-student-sync
 */
import { config } from "dotenv";
import { resolve } from "path";
import mongoose from "mongoose";

config({ path: resolve(process.cwd(), ".env.local") });

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error("Error: MONGODB_URI not found in .env.local");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  const { findSyncIssues } = await import("../src/server/students/repository");

  const issues = await findSyncIssues();
  for (const issue of issues.slice(0, 200)) {
    console.log(`${issue.rollNo || "(no roll no)"}  user ${issue.userId}: ${issue.problems.join("; ")}`);
  }
  if (issues.length > 200) console.log(`… and ${issues.length - 200} more`);
  console.log(issues.length === 0 ? "All student records are in sync." : `${issues.length} student(s) out of sync.`);

  await mongoose.disconnect();
  process.exit(issues.length === 0 ? 0 : 2);
}

main().catch((error) => {
  console.error("Check failed:", error);
  process.exit(1);
});
