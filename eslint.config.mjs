import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  { ignores: [".next/**", ".worktrees/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // These two shader-background components need @ts-nocheck: `three` ships
    // no type declarations here, and react-three-fiber's intrinsic elements
    // (<mesh>, <shaderMaterial uniforms=...>) don't type-check without it.
    files: ["app/components/SilkBackground.tsx", "app/components/WebThreadsBackground.tsx"],
    rules: { "@typescript-eslint/ban-ts-comment": "off" },
  },
];

export default eslintConfig;
