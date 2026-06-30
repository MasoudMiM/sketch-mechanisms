import tseslint from "typescript-eslint";
import { fileURLToPath } from "node:url";
import path from "node:path";

const tsconfigRootDir = path.dirname(fileURLToPath(import.meta.url));

// eslint-plugin-obsidianmd needs Node >= 20.11 (it uses import.meta.dirname).
// On older Node its import throws, so load it optionally and fall back to the
// TypeScript rules only — `npm run lint` still runs everywhere.
let obsidianConfigs = [];
try {
  const obsidianmd = (await import("eslint-plugin-obsidianmd")).default;
  obsidianConfigs = obsidianmd.configs.recommended;
} catch {
  console.warn("[eslint] eslint-plugin-obsidianmd skipped (needs Node >= 20.11); running TypeScript rules only.");
}

export default tseslint.config(
  { ignores: ["main.js", "esbuild.config.mjs", "eslint.config.mjs", "test/**"] },
  ...tseslint.configs.recommendedTypeChecked,
  ...obsidianConfigs,
  {
    languageOptions: { parserOptions: { project: "./tsconfig.json", tsconfigRootDir } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
      }],
    },
  }
);
