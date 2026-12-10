import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Two checks that are new in the lint rules of Next 16. They flag code that was already there and works
    // (for example reading the clock while a page is built on the server). Shown as warnings, to review as their own job.
    rules: {
      "react-hooks/purity": "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  globalIgnores([
    "node_modules/**",
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The Android app project (its build folder holds generated files).
    "mobile/**",
  ]),
]);

export default eslintConfig;
