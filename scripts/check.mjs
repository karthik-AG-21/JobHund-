import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const isWindows = process.platform === "win32";
const npm = isWindows ? "npm.cmd" : "npm";
const env = {
  ...process.env,
  NODE_PATH: [
    path.join(root, "frontend", "node_modules"),
    process.env.NODE_PATH,
  ]
    .filter(Boolean)
    .join(path.delimiter),
};
const steps = [
  {
    label: "Frontend TypeScript",
    directory: "frontend",
    args: ["exec", "--", "tsc", "--noEmit"],
  },
  { label: "Frontend lint", directory: "frontend", args: ["run", "lint"] },
  { label: "Frontend build", directory: "frontend", args: ["run", "build"] },
  {
    label: "Backend TypeScript",
    directory: "backend",
    args: ["exec", "--", "tsc", "--noEmit"],
  },
  { label: "Backend lint", directory: "backend", args: ["run", "lint"] },
  { label: "Backend build", directory: "backend", args: ["run", "build"] },
  { label: "Backend unit tests", directory: "backend", args: ["test"] },
  {
    label: "Auth helper tests",
    directory: "backend",
    args: ["run", "test:auth-ui"],
  },
  {
    label: "API and browser integration tests",
    directory: "backend",
    args: ["run", "test:saves"],
  },
];

const results = [];
for (const step of steps) {
  console.log(`\n== ${step.label} ==`);
  const command = isWindows ? process.env.ComSpec || "cmd.exe" : npm;
  const args = isWindows
    ? ["/d", "/s", "/c", `${npm} ${step.args.join(" ")}`]
    : step.args;
  const result = spawnSync(command, args, {
    cwd: path.join(root, step.directory),
    env,
    stdio: "inherit",
  });
  const passed = result.status === 0;
  results.push({ label: step.label, passed });
  if (result.error) console.error(result.error);
}

const labelWidth = Math.max(...results.map(({ label }) => label.length));
console.log("\nQuality check results");
console.log(`| ${"Check".padEnd(labelWidth)} | Result |`);
console.log(`|-${"-".repeat(labelWidth)}-|--------|`);
for (const { label, passed } of results) {
  console.log(`| ${label.padEnd(labelWidth)} | ${passed ? "PASS" : "FAIL"}   |`);
}

if (results.some(({ passed }) => !passed)) process.exitCode = 1;
