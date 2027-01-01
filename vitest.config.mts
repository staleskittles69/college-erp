import { defineConfig } from "vitest/config";
import { fileURLToPath } from "url";

// Dummy values so lib modules that throw on missing env vars (db.ts, auth.ts)
// can be imported in tests without needing real secrets or a live database.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    globalSetup: ["./src/test/globalSetup.ts"],
    // Integration tests start real queries against MongoDB; give slow CI machines some room.
    testTimeout: 20000,
    hookTimeout: 60000,
    env: {
      // The demo rules are tested with the switch on; demoOff.test.ts turns it off.
      NEXT_PUBLIC_DEMO: "1",
      JWT_SECRET: "test-secret-not-used-in-production",
      MONGODB_URI: "mongodb://localhost:27017/college-erp-test",
    },
  },
});
