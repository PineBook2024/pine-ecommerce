import tseslint from "typescript-eslint";
export default tseslint.config(
  {
    ignores: [
      "**/.next/**",
      "**/node_modules/**",
      "**/dist/**",
      "**/.expo/**",
      ".tools/**",
      "backend/**",
      "**/generated.ts",
    ],
  },
  ...tseslint.configs.recommended,
);
