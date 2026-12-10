import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "dev-dist", "node_modules", "api/**/*.js", "tests/fixtures/*.cjs", "playwright-report", "test-results", "src/ui/liquid-glass/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { ...reactHooks.configs.flat.recommended, files: ["src/**/*.{ts,tsx}"] },
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-non-null-assertion": "error",
      "no-restricted-imports": ["error", { patterns: [{ group: ["../*/../*"], message: "Import a feature through its index.ts." }] }],
    },
  },
);
