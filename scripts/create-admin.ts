/**
 * Creates an admin login for a real school or college, with a random password that is shown once
 * and must be changed at the first login. Use this instead of `npm run seed`, whose sample logins
 * have passwords anyone can read on GitHub.
 *
 * Run:  npm run create-admin -- <email> ["Full Name"]
 * Uses MONGODB_URI from the environment, else from .env.local.
 */
import { config } from "dotenv";
import { resolve } from "path";
import mongoose from "mongoose";
import { z } from "zod";
import { generateRandomPassword, hashPassword } from "../src/lib/auth";

config({ path: resolve(process.cwd(), ".env.local") });

async function main() {
  const email = z.string().trim().toLowerCase().email().safeParse(process.argv[2]);
  if (!email.success) throw new Error('Give a valid email: npm run create-admin -- office@school.in "Full Name"');
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI not set (environment or .env.local)");

  await mongoose.connect(uri);
  console.log(`Database: ${uri.replace(/\/\/[^@/]*@/, "//***@").split("?")[0]}`);
  const User = (await import("../src/models/User")).default;
  if (await User.exists({ email: email.data })) throw new Error(`${email.data} already has a login. Nothing was changed.`);

  const password = generateRandomPassword(16);
  await User.create({
    name: process.argv[3]?.trim() || "Administrator",
    email: email.data,
    password: await hashPassword(password),
    role: "admin",
    mustChangePassword: true,
  });
  console.log(`Created admin ${email.data}\nPassword (shown only once): ${password}`);
}

main()
  .catch((error) => {
    console.error("Stopped:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
