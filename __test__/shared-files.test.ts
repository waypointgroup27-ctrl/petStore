// The files this shop shares with the others are copies (shared.lock.json lists them). This fails when
// one was edited here: change it in WaypointGroup/shared, then run `node shared/sync.mjs` there.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

const { files } = JSON.parse(read("shared.lock.json")) as { files: Record<string, string> };

for (const [path, expected] of Object.entries(files)) {
  test(`${path} is the shared copy, unchanged`, () => {
    const actual = createHash("sha256").update(read(path)).digest("hex");
    assert.equal(actual, expected, `${path} was edited here. Change it in WaypointGroup/shared.`);
  });
}
