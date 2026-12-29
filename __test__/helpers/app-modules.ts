// Lets a test import a `lib/` module that takes a GraphQL fragment from a component, such as
// `lib/collection.ts`. Node runs `.ts` files itself but can't load `.tsx`, so this compiles them
// on the way in, and resolves the `~/` alias. Import it before the dynamic import of the module.
//
// It's for loading loaders, not for testing components: logic still belongs in `app/lib/*.ts`.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const APP_ROOT = new URL("../../app/", import.meta.url);
/** Files Vite turns into a URL. Tests only need them to load. */
const ASSET = /\.(?:css|svg|webp|png|jpg)(?:\?url)?$/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const isAlias = specifier.startsWith("~/");
    const isAppRelative =
      specifier.startsWith(".") && context.parentURL?.startsWith(APP_ROOT.href) === true;
    if (!isAlias && !isAppRelative) return nextResolve(specifier, context);

    const url = isAlias
      ? new URL(specifier.slice(2), APP_ROOT)
      : new URL(specifier, context.parentURL);
    if (ASSET.test(url.href)) return { url: url.href, shortCircuit: true };
    const file = [`${url.href}.ts`, `${url.href}.tsx`, url.href].find((href) =>
      existsSync(fileURLToPath(href)),
    );
    return file ? { url: file, shortCircuit: true } : nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (ASSET.test(url)) {
      return { format: "module", source: `export default "/asset";`, shortCircuit: true };
    }
    if (!url.startsWith(APP_ROOT.href) || !url.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
