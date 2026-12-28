// Tests for `lib/public-url.ts`: the redirect that tidies repeated slashes.
import assert from "node:assert/strict";
import test from "node:test";

import { repeatedSlashRedirect } from "../app/lib/public-url.ts";

const redirect = (path: string) => repeatedSlashRedirect(new URL(`https://shop.example${path}`));

test("a tidy path isn't redirected", () => {
  for (const path of ["/", "/collections/dogs", "/search?q=a//b"]) {
    assert.equal(redirect(path), null, path);
  }
});

test("repeated slashes become one, and the query is kept", () => {
  assert.equal(redirect("//collections///dogs"), "/collections/dogs");
  // Regression: the query was dropped, so a filtered or tagged link lost its filters.
  assert.equal(redirect("//collections/dogs?sort_by=price"), "/collections/dogs?sort_by=price");
  assert.equal(redirect("/search//?q=a//b"), "/search/?q=a//b");
});

test("the redirect always stays on this site", () => {
  // `//host/x` in a Location header would be another site.
  const location = redirect("//evil.example//x?next=//evil.example");
  assert.equal(location, "/evil.example/x?next=//evil.example");
  assert.equal(new URL(location ?? "", "https://shop.example").origin, "https://shop.example");
});
