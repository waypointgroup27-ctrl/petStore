// /google-products.xml, run through Hydrogen's real client with a stubbed Storefront API.
import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";

import { RouterContextProvider } from "react-router";

import routes from "../app/routes.ts";
import "./helpers/app-modules.ts";
import { searchProduct as product, searchVariant as variant } from "./helpers/search-product.ts";

const { DELIVERY_PRICES, productListXml } = await import("../app/lib/product-list.ts");
const { loader } = await import("../app/routes/google-products.ts");
const { envContext } = await import("../app/lib/env.ts");
const { createRequestStorefrontClient, storefrontClientContext } =
  await import("../app/lib/storefront.ts");

type Product = ReturnType<typeof product>;

const ORIGIN = "https://shop.example";

afterEach(() => mock.restoreAll());

/** Each item's elements: name to its texts. */
function items(xml: string): Map<string, string[]>[] {
  return [...xml.matchAll(/<item>(.*?)<\/item>/g)].map(([, item]) => {
    const fields = new Map<string, string[]>();
    for (const [, name, text] of item.matchAll(/<g:(\w+)>(.*?)<\/g:\1>/g)) {
      fields.set(name, [...(fields.get(name) ?? []), text]);
    }
    return fields;
  });
}
const listed = (...products: Product[]) => items(productListXml(ORIGIN, products));

test("a product with nothing to choose is one item at its plain address", () => {
  const [item, ...others] = listed(
    product({
      brand: { value: "Ralph & Co" },
      type: { value: '["Beds"]' },
      summary: { value: "A tweed bed" },
      benefits: { value: '["Washable cover"]' },
      specifications: { value: "Size: 60cm\n\nCare: Wash cool." },
    }),
  );
  assert.equal(others.length, 0);
  assert.deepEqual(Object.fromEntries(item), {
    id: ["shopify_GB_7_1"],
    title: ["Dog Bed"],
    description: ["A tweed bed. Washable cover. Size: 60cm. Care: Wash cool."],
    link: [`${ORIGIN}/products/dog-bed`],
    image_link: ["https://cdn.example/1.jpg"],
    availability: ["in_stock"],
    price: ["9.50 GBP"],
    condition: ["new"],
    brand: ["Ralph &amp; Co"],
    product_type: ["Beds"],
    excluded_destination: ["Shopping_ads", "Display_ads"],
  });
});

test("each variant has its own name, address, photo, stock, price and barcode", () => {
  const own = "https://cdn.example/2.jpg";
  const [small, large] = listed(
    product({ images: { nodes: [{ url: "https://cdn.example/1.jpg" }, { url: own }] } }, [
      variant(1, { Size: "Small: Pug" }),
      variant(
        2,
        { Size: "Large: Labrador" },
        {
          availableForSale: false,
          price: { amount: "12.0", currencyCode: "GBP" },
          image: { url: own },
          barcode: "5060750529249",
        },
      ),
    ]),
  );
  assert.deepEqual(small.get("title"), ["Dog Bed, Small"]);
  assert.deepEqual(small.get("item_group_id"), ["7"]);
  assert.deepEqual(small.get("item_group_title"), ["Dog Bed"]);
  assert.deepEqual(small.get("variant_option"), ["<g:name>Size</g:name><g:value>Small</g:value>"]);
  assert.equal(small.has("gtin"), false);
  assert.deepEqual(large.get("id"), ["shopify_GB_7_2"]);
  assert.deepEqual(large.get("link"), [`${ORIGIN}/products/dog-bed?Size=Large%3A+Labrador`]);
  assert.deepEqual(large.get("size"), ["Large"]);
  assert.deepEqual(large.get("image_link"), [own]);
  assert.deepEqual(large.get("additional_image_link"), ["https://cdn.example/1.jpg"]);
  assert.deepEqual(large.get("availability"), ["out_of_stock"]);
  assert.deepEqual(large.get("price"), ["12.00 GBP"]);
  assert.deepEqual(large.get("gtin"), ["5060750529249"]);
});

test("an option is named as the product page names it, not as its supplier does", () => {
  const [medium] = listed(
    product({}, [variant(1, { Title: "Medium: Pug" }), variant(2, { Title: "Large: Labrador" })]),
  );
  assert.deepEqual(medium.get("variant_option"), [
    "<g:name>Size</g:name><g:value>Medium</g:value>",
  ]);
  assert.deepEqual(medium.get("size"), ["Medium"]);
  assert.deepEqual(medium.get("link"), [`${ORIGIN}/products/dog-bed?Title=Medium%3A+Pug`]);
});

test("delivery is the supplier's price, and an unknown supplier's is left to Merchant Center", () => {
  for (const [vendor, price] of DELIVERY_PRICES) {
    const xml = productListXml(ORIGIN, [product({ vendor })]);
    const expected = `<g:country>GB</g:country><g:price>${price.toFixed(2)} GBP</g:price>`;
    assert.ok(xml.includes(expected), vendor);
  }
  assert.equal(listed(product())[0].has("shipping"), false);
});

test("text is made safe for XML, and a product with no photo is left out", () => {
  const [item] = listed(product({ title: 'Oak & "Tweed" <Bed>\u0007™', handle: "bed™" }));
  assert.deepEqual(item.get("title"), ["Oak &amp; &quot;Tweed&quot; &lt;Bed&gt;™"]);
  assert.deepEqual(item.get("description"), item.get("title"), "no words of ours: its name only");
  assert.deepEqual(item.get("link"), [`${ORIGIN}/products/bed%E2%84%A2`]);
  const log = mock.method(console, "error", () => {});
  assert.deepEqual(listed(product({ images: { nodes: [] } })), []);
  assert.match(String(log.mock.calls[0].arguments[0]), /\/products\/dog-bed/);
});

type Page = { products?: Product[]; next?: string; errors?: { message: string }[] };

/** Loads the list. `answer` gives each page of products, by the cursor it was asked for. */
function loadList(answer: (after: string | null) => Page | Response, env = {}) {
  const asked: (string | null)[] = [];
  mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const { variables } = JSON.parse(await new Request(input, init).text());
    asked.push(variables.after);
    const page = answer(variables.after);
    if (page instanceof Response) return page;
    const { products: nodes, next, errors } = page;
    const pageInfo = { hasNextPage: next !== undefined, endCursor: next ?? null };
    return Response.json({ data: nodes ? { products: { nodes, pageInfo } } : null, errors });
  });
  const url = new URL("/google-products.xml", ORIGIN);
  const request = new Request(url);
  const context = new RouterContextProvider();
  const store = {
    PRIVATE_STOREFRONT_API_TOKEN: "shpat_test",
    PUBLIC_STORE_DOMAIN: "real-store.myshopify.com",
  };
  context.set(envContext, { ...store, ...env });
  const cache = { match: async () => undefined, put: async () => {}, delete: async () => false };
  context.set(
    storefrontClientContext,
    createRequestStorefrontClient(request, store, cache, () => {}),
  );
  const response = loader({ request, url, pattern: "/google-products.xml", params: {}, context });
  return { asked, response };
}

test("registers the route, and lists every page of products as cacheable XML", async () => {
  assert.ok(
    routes.some(
      ({ path, file }) => path === "google-products.xml" && file === "routes/google-products.ts",
    ),
  );
  const { asked, response } = loadList((after) =>
    after
      ? { products: [product({ handle: "second" })] }
      : { products: [product({ handle: "first" })], next: "one" },
  );
  const answer = await response;
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("content-type"), "application/xml; charset=utf-8");
  assert.equal(answer.headers.get("cache-control"), "public, max-age=600");
  assert.deepEqual(
    items(await answer.text()).flatMap((item) => item.get("link")),
    [`${ORIGIN}/products/first`, `${ORIGIN}/products/second`],
  );
  assert.deepEqual(asked, [null, "one"]);
});

test("answers 503, never a short list, when any page of it fails", async () => {
  mock.method(console, "error", () => {});
  const failures: (Page | Response)[] = [
    {},
    { products: [product()], errors: [{ message: "Throttled" }] },
    new Response("Bad gateway", { status: 502 }),
  ];
  for (const failure of failures) {
    const { response } = loadList((after) =>
      after ? failure : { products: [product()], next: "one" },
    );
    assert.equal((await response).status, 503);
  }
  const { response } = loadList(() => ({ products: [] }));
  assert.equal((await response).status, 503, "a shop with nothing for sale is a mistake");
});

test("a product with more variants than were read is still listed, and logged", async () => {
  const log = mock.method(console, "error", () => {});
  const long = product();
  long.variants.pageInfo.hasNextPage = true;
  const { response } = loadList(() => ({ products: [long] }));
  assert.equal(items(await (await response).text()).length, 1);
  assert.match(String(log.mock.calls[0].arguments[0]), /\/products\/dog-bed/);
});

test("staging has no list", async () => {
  const { asked, response } = loadList(() => ({ products: [] }), { APP_ENV: "staging" });
  assert.equal((await response).status, 404);
  assert.equal(asked.length, 0);
});
