/**
 * Checks a restored backup against the original database. Only READS, from both. See docs/backups.md.
 * Run: npm run scripts:check-restore
 * Reads ORIGINAL_MONGODB_URI and RESTORED_MONGODB_URI from the environment, else from .env.local.
 * Exits with 1 if the restored copy must not be used yet.
 */
import { config } from "dotenv";
import { resolve } from "path";
import { MongoClient } from "mongodb";
import { checkRestore } from "../src/server/backup/checkRestore";

config({ path: resolve(process.cwd(), ".env.local") });

const withoutPassword = (uri: string) => uri.replace(/\/\/[^/]*@/, "//***@").split("?")[0];

async function main() {
  const originalUri = process.env.ORIGINAL_MONGODB_URI;
  const restoredUri = process.env.RESTORED_MONGODB_URI;
  if (!originalUri || !restoredUri) throw new Error("Set ORIGINAL_MONGODB_URI and RESTORED_MONGODB_URI (environment or .env.local)");
  if (withoutPassword(originalUri) === withoutPassword(restoredUri)) throw new Error("Both addresses are the same database");

  const clients = [originalUri, restoredUri].map((uri) => new MongoClient(uri, { serverSelectionTimeoutMS: 15000 }));
  try {
    await Promise.all(clients.map((client) => client.connect()));
    const [original, restored] = clients.map((client) => client.db());
    console.log(`Original: ${withoutPassword(originalUri)}\nRestored: ${withoutPassword(restoredUri)}\n`);
    const report = await checkRestore(original, restored);
    console.log(`Checked ${report.collectionsChecked} collections.`);
    if (report.differences.length) console.log(`\nDifferences to look at (normal if the backup is older):\n- ${report.differences.join("\n- ")}`);
    if (report.problems.length) {
      console.log(`\nPROBLEMS. Don't use this copy until they're fixed:\n- ${report.problems.join("\n- ")}`);
      process.exitCode = 1;
    } else {
      console.log("\nNo problems found.");
    }
  } finally {
    await Promise.all(clients.map((client) => client.close()));
  }
}

main().catch((error) => {
  console.error("Stopped:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
