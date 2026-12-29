import { reactRouter } from "@react-router/dev/vite";
import { localHttps } from "@shopify/hydrogen/vite";
import { oxygen } from "@shopify/mini-oxygen/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const oxygenPlugins = oxygen();
const enabled = process.env.npm_lifecycle_event === "dev:https";
const httpsOptions = { enabled };

type ModuleGraph = { getModuleInfo: (id: string) => { importers: readonly string[] } | null };

/** Whether `app/root.tsx`, which every page loads, is the module or imports it, however far up. */
function isInLayout(id: string, graph: ModuleGraph): boolean {
  // The loop also visits what it adds.
  const found = new Set([id]);
  for (const current of found) {
    if (current.split("?")[0]?.endsWith("/app/root.tsx")) return true;
    // Not `dynamicImporters`: what the layout loads later isn't in the first download.
    for (const importer of graph.getModuleInfo(current)?.importers ?? []) found.add(importer);
  }
  return false;
}

export default defineConfig({
  plugins: [localHttps(httpsOptions), tailwindcss(), ...oxygenPlugins, reactRouter()],
  resolve: {
    tsconfigPaths: true,
  },
  build: {
    // Allow a strict Content-Security-Policy
    // without inlining assets as base64:
    assetsInlineLimit: 0,
  },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  // One file for our own code that every page needs. Left to itself, the build makes
                  // ten small ones, which compress worse (about 4 KB a page) and cost ten requests.
                  debugName: "layout",
                  test: /\/app\/(?:components|lib)\//,
                  name: (id, graph) => (isInLayout(id, graph) ? "layout" : null),
                },
              ],
            },
          },
        },
      },
    },
  },
  ssr: {
    optimizeDeps: {
      /**
       * Include dependencies here if they throw CJS<>ESM errors.
       * For example, for the following error:
       *
       * > ReferenceError: module is not defined
       * >   at /Users/.../node_modules/example-dep/index.js:1:1
       *
       * Include 'example-dep' in the array below.
       * @see https://vitejs.dev/config/dep-optimization-options
       */
      include: [
        "react",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "react-dom",
        "react-dom/server",
        "react-router > set-cookie-parser",
        "react-router > cookie",
        "react-router",
      ],
    },
  },
  server: {
    allowedHosts: [".tryhydrogen.dev"],
  },
});
