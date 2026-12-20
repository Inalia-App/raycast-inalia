import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format } from "prettier";

// Validate a disposable copy so neither the standalone project nor a PR checkout is modified.
const root = mkdtempSync(join(tmpdir(), "inalia-store-"));
const cwd = join(root, "inalia");
const read = (file) => readFileSync(file, "utf8");
const manifest = JSON.parse(read("package.json"));
const tsconfig = JSON.parse(read("tsconfig.json"));
const writeJSON = async (file, value) => {
  const text = await format(JSON.stringify(value), { ...manifest.prettier, parser: "json" });
  writeFileSync(join(cwd, file), text);
};

for (const file of ["assets", "metadata", "src", "eslint.config.js", "CHANGELOG.md", "package-lock.json"]) {
  cpSync(file, join(cwd, file), { recursive: true });
}
delete manifest.scripts.test;
delete manifest.scripts["prepare-store"];
delete manifest.devDependencies.vitest;
tsconfig.include = tsconfig.include.filter((entry) => entry !== "tests");
await writeJSON("package.json", manifest);
await writeJSON("tsconfig.json", tsconfig);
const [about, development] = read("README.md").split("\n## Development\n");
if (!development) throw new Error("Missing README development section boundary");
writeFileSync(join(cwd, "README.md"), about.trimEnd() + "\n");

const npm = (...args) => execFileSync("npm", args, { cwd, stdio: "inherit" });
try {
  npm("install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund");
  npm("ci", "--no-audit", "--no-fund");
  npm("run", "build", "--", "--output", join(cwd, "dist"));
  npm("exec", "--", "ray", "lint");
} finally {
  for (const file of ["node_modules", "dist", "raycast-env.d.ts"]) {
    rmSync(join(cwd, file), { recursive: true, force: true });
  }
}
console.log(`Store export: ${cwd}`);
