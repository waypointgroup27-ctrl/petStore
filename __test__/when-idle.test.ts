// When work that can wait for the page to be drawn runs (lib/when-idle.ts).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { whenIdle } from "../app/lib/when-idle.ts";

type Call = { name: string; args: unknown[] };

/** Stands in for the browser's `window`, and records the calls made to it. */
function fakeWindow(names: string[]): Call[] {
  const calls: Call[] = [];
  const window = Object.fromEntries(
    names.map((name) => [
      name,
      (...args: unknown[]) => {
        calls.push({ name, args });
        return 7;
      },
    ]),
  );
  Object.defineProperty(globalThis, "window", { value: window, configurable: true });
  return calls;
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

test("waits for the browser to be idle, but not for ever", () => {
  const calls = fakeWindow(["requestIdleCallback", "cancelIdleCallback"]);
  const task = () => {};

  const cancel = whenIdle(task);
  assert.deepEqual(calls, [{ name: "requestIdleCallback", args: [task, { timeout: 2000 }] }]);

  cancel();
  assert.deepEqual(calls[1], { name: "cancelIdleCallback", args: [7] });
});

test("uses a short timer in Safari, which has no requestIdleCallback", () => {
  const calls = fakeWindow(["setTimeout", "clearTimeout"]);
  const task = () => {};

  const cancel = whenIdle(task);
  assert.deepEqual(calls, [{ name: "setTimeout", args: [task, 200] }]);

  cancel();
  assert.deepEqual(calls[1], { name: "clearTimeout", args: [7] });
});
