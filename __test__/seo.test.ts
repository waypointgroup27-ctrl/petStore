import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Resolve the app's `~/*` alias so the module can run under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic imports: static imports are linked before this module body registers the hook.
const { breadcrumbList } = await import("../app/lib/seo.ts");

test("a breadcrumb trail starts at Home and has full addresses", () => {
  const list = breadcrumbList("https://shop.example", [
    { name: "Dogs", path: "/collections/dogs" },
  ]);
  assert.deepEqual(list.itemListElement, [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://shop.example/" },
    {
      "@type": "ListItem",
      position: 2,
      name: "Dogs",
      item: "https://shop.example/collections/dogs",
    },
  ]);
});
