import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist", "ereter-dp12-analysis"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    files: ["scripts/**"],
    languageOptions: { globals: { console: "readonly", fetch: "readonly", process: "readonly" } },
  },
  {
    // core は画面から独立させる (docs/design.md 3)
    files: ["src/core/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["react", "react-dom", "**/ui/**"] }],
    },
  },
]);
