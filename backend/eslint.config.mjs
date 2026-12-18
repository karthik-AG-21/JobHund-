import { createRequire } from "node:module";

const requireFromFrontend = createRequire(
  new URL("../frontend/package.json", import.meta.url),
);
const typescriptEslint = requireFromFrontend("typescript-eslint");

export default typescriptEslint.config(
  ...typescriptEslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
);
