// `npm run check`: every check CI runs, in order, stopping at the first failure.
// The GraphQL validation step is skipped on Windows only, where Hydrogen's
// `gql check` fails with "fetch failed" (gql.tada reads the C:\ schema path as a
// URL). CI runs on Linux, so it always runs there.
import { spawnSync } from "node:child_process";

const steps = [
  ["Route types", "npx react-router typegen"],
  ["TypeScript", "npx tsc"],
  ["Tests", "npm test"],
  ["Build", "npm run build"],
  ["GraphQL queries", "npx hydrogen gql check --fail-on-warn", { skipOnWindows: true }],
];

for (const [name, command, options = {}] of steps) {
  if (options.skipOnWindows && process.platform === "win32") {
    console.log(`\n▶ ${name}: SKIPPED on Windows (CI runs it). ${command}`);
    continue;
  }
  console.log(`\n▶ ${name}: ${command}`);
  const { status } = spawnSync(command, { stdio: "inherit", shell: true });
  if (status !== 0) {
    console.error(`\n✖ ${name} failed. Fix it before you push.`);
    process.exit(status ?? 1);
  }
}
console.log("\n✔ All checks passed.");
