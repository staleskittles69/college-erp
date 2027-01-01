import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  {
    rules: {
      // Most pages load their data in an effect when they open, which this newer rule refuses. The pattern
      // works; changing it means rewriting some 40 screens, so it's left for when they're next reworked.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts", ".codebase-memory/**"]),
]);
