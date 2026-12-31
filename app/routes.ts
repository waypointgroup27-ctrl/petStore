import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("products/:handle", "routes/product.tsx"),
  route("collections", "routes/collections.tsx"),
  route("collections/:handle", "routes/collection.tsx"),
  route("cart", "routes/cart.tsx"),
  route("search", "routes/search.tsx"),
  route("account", "routes/account.tsx"),
  route("pages/accessibility", "routes/accessibility.tsx"),
  route("usage-statistics", "routes/usage-statistics.tsx"),
  route("pages/:handle", "routes/page.tsx"),
  route("policies/:handle", "routes/policy.tsx"),
  route("api/recently-viewed", "routes/api.recently-viewed.ts"),
  route("api/quick-add/:handle", "routes/api.quick-add.ts"),
  route("api/products/*", "routes/api.products.ts"),
  route("robots.txt", "routes/robots.ts"),
  route("sitemap.xml", "routes/sitemap.ts"),
  route("google-products.xml", "routes/google-products.ts"),
  route("*", "routes/catchall.tsx"),
] satisfies RouteConfig;
