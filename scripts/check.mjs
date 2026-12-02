// `npm run check`: every check CI runs, in order, stopping at the first failure.
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const steps = [
  ["Formatting", () => run("npm run format:check")],
  ["Lint", () => run("npm run lint")],
  ["Route types", () => run("npx react-router typegen")],
  ["TypeScript", () => run("npx tsc")],
  ["Tests", () => run("npm test")],
  ["Build", () => run("npm run build")],
  [
    "GraphQL queries",
    () =>
      process.platform === "win32"
        ? checkGraphQLOnWindows()
        : run("npx hydrogen gql check --fail-on-warn"),
  ],
];

function run(command) {
  console.log(`  $ ${command}`);
  return spawnSync(command, { stdio: "inherit", shell: true }).status ?? 1;
}

// `hydrogen gql check` writes a temporary tsconfig with absolute schema paths, and
// gql.tada reads a Windows path (C:\...) as a URL, so it fails with "fetch failed".
// This writes the same config with relative paths and runs gql.tada directly.
// Keep it in step with createGraphQLPluginConfig in @shopify/hydrogen/dist/cli/index.mjs.
function checkGraphQLOnWindows() {
  const hydrogenRoot = resolve(
    dirname(fileURLToPath(import.meta.resolve("@shopify/hydrogen"))),
    "../..",
  );
  const requireFromHydrogen = createRequire(join(hydrogenRoot, "package.json"));
  const gqlTadaCli = join(
    dirname(requireFromHydrogen.resolve("gql.tada/package.json")),
    "bin",
    "cli.js",
  );
  const schema = (file) =>
    `./${relative(process.cwd(), join(hydrogenRoot, "dist", file)).replaceAll("\\", "/")}`;
  const tsconfig = `.hydrogen-gql-check-${process.pid}.json`; // gitignored (.hydrogen-gql-*.json)
  const plugin = {
    name: "gql.tada/ts-plugin",
    schemas: [
      {
        name: "storefront",
        schema: schema("storefront.schema.json"),
        tadaOutputLocation: "storefront-graphql-env.d.ts",
      },
      {
        name: "customer-account",
        schema: schema("customer-account.schema.json"),
        tadaOutputLocation: "customer-account-graphql-env.d.ts",
      },
    ],
    trackFieldUsage: false,
  };
  writeFileSync(
    tsconfig,
    JSON.stringify({ extends: "./tsconfig.json", compilerOptions: { plugins: [plugin] } }),
  );
  try {
    return run(`node "${gqlTadaCli}" check --tsconfig ${tsconfig} --level info --fail-on-warn`);
  } finally {
    rmSync(tsconfig, { force: true });
  }
}

for (const [name, step] of steps) {
  console.log(`\n▶ ${name}`);
  const status = step();
  if (status !== 0) {
    console.error(`\n✖ ${name} failed. Fix it before you push.`);
    process.exit(status);
  }
}
console.log("\n✔ All checks passed.");
