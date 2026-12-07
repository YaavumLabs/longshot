import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local builds with NEXT_DIST_DIR (gitignored).
    ".next-*/**",
    // Third-party pm-AMM hackathon kit, copied unchanged.
    "src/lib/pm-amm-kit/**",
    // Third-party tasteskill design kit served to the landing page, copied unchanged.
    "public/assets/**",
  ]),
]);

export default eslintConfig;
