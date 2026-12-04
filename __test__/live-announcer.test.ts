// Tests for lib/live-announcer.ts: the timing that makes NVDA speak a message (silent change
// first, one-step replace, clear afterwards), run against fake regions and a hand-driven clock.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  ANNOUNCE_CLEAR_MS,
  ANNOUNCE_PRIME_MS,
  ANNOUNCE_SETTLE_MS,
  announce as announceToDocument,
  createAnnouncer,
  markRepeat,
} from "../app/lib/live-announcer.ts";

// A region as the announcer sees it, recording each change so a test can check what a screen
// reader would have been given, and in what order.
class FakeRegion {
  changes: string[] = [];
  #text = "";
  get textContent(): string {
    return this.#text;
  }
  set textContent(value: string | null) {
    this.#text = value ?? "";
    this.changes.push(`text:${JSON.stringify(this.#text)}`);
  }
  append(): void {
    this.changes.push("silent");
  }
}

// Timers driven by hand: `advance(ms)` runs whatever falls due, in order.
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, { at: number; run: () => void }>();
  return {
    setTimer(run: () => void, ms: number) {
      const id = nextId++;
      pending.set(id, { at: now + ms, run });
      return id;
    },
    clearTimer(id: unknown) {
      if (typeof id === "number") pending.delete(id);
    },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...pending.entries()]
          .filter(([, timer]) => timer.at <= end)
          .sort(([, a], [, b]) => a.at - b.at)[0];
        if (!due) break;
        pending.delete(due[0]);
        now = due[1].at;
        due[1].run();
      }
      now = end;
    },
  };
}

function setup(initial: FakeRegion | null) {
  let region = initial;
  const clock = fakeClock();
  const announce = createAnnouncer<"silent">({
    findRegion: () => region,
    silentNode: () => "silent",
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });
  return {
    announce,
    clock,
    moveTo(next: FakeRegion | null) {
      region = next;
    },
  };
}

describe("announce", () => {
  test("primes the region silently, writes once focus has settled, then clears", () => {
    const page = new FakeRegion();
    const { announce, clock } = setup(page);

    announce("Harness added to your cart.");
    assert.deepEqual(page.changes, ["silent"], "only a silent change straight away");

    clock.advance(ANNOUNCE_SETTLE_MS - 1);
    assert.equal(page.textContent, "", "nothing is said while focus may still be moving");

    clock.advance(1);
    assert.equal(page.textContent, "Harness added to your cart.");

    clock.advance(ANNOUNCE_CLEAR_MS);
    assert.equal(page.textContent, "", "cleared, so returning focus doesn't re-read it");
  });

  test("replaces the text in one step, never emptying it first", () => {
    const page = new FakeRegion();
    const { announce, clock } = setup(page);

    announce("First.");
    clock.advance(ANNOUNCE_SETTLE_MS);
    announce("Second.");
    clock.advance(ANNOUNCE_SETTLE_MS);

    assert.deepEqual(page.changes, ["silent", 'text:"First."', 'text:"Second."']);
  });

  test("a repeat of the same message still changes the region", () => {
    const page = new FakeRegion();
    const { announce, clock } = setup(page);

    announce("Cart updated.");
    clock.advance(ANNOUNCE_SETTLE_MS);
    announce("Cart updated.");
    clock.advance(ANNOUNCE_SETTLE_MS);

    assert.equal(page.textContent, "Cart updated. ");
  });

  test("a newer message cancels one still waiting", () => {
    const page = new FakeRegion();
    const { announce, clock } = setup(page);

    announce("Old.");
    clock.advance(ANNOUNCE_SETTLE_MS / 2);
    announce("New.");
    clock.advance(ANNOUNCE_SETTLE_MS);

    assert.ok(!page.changes.includes('text:"Old."'), "the stale message is never written");
    assert.equal(page.textContent, "New.");
  });

  test("a dialog that opens while the message waits gets its own silent change first", () => {
    const page = new FakeRegion();
    const dialog = new FakeRegion();
    const { announce, clock, moveTo } = setup(page);

    announce("Harness added to your cart.");
    moveTo(dialog);
    clock.advance(ANNOUNCE_SETTLE_MS);
    assert.deepEqual(dialog.changes, ["silent"]);
    assert.equal(page.textContent, "", "nothing goes to the page's inert region");

    clock.advance(ANNOUNCE_PRIME_MS);
    assert.equal(dialog.textContent, "Harness added to your cart.");
  });

  test("clearing leaves a newer message alone", () => {
    const page = new FakeRegion();
    const { announce, clock } = setup(page);

    announce("First.");
    clock.advance(ANNOUNCE_SETTLE_MS);
    announce("Second.");
    clock.advance(ANNOUNCE_SETTLE_MS + ANNOUNCE_CLEAR_MS - 1);
    assert.equal(page.textContent, "Second.");
  });

  test("a region still holding a message isn't primed, so the old message isn't re-read", () => {
    const page = new FakeRegion();
    const { announce, clock } = setup(page);

    announce("First.");
    clock.advance(ANNOUNCE_SETTLE_MS);
    announce("Second.");
    assert.equal(page.changes.filter((change) => change === "silent").length, 1);
  });

  test("a message is still cleared after a newer one goes to another region", () => {
    const page = new FakeRegion();
    const dialog = new FakeRegion();
    const { announce, clock, moveTo } = setup(page);

    announce("On the page.");
    clock.advance(ANNOUNCE_SETTLE_MS);
    moveTo(dialog);
    announce("In the dialog.");
    clock.advance(ANNOUNCE_CLEAR_MS);
    assert.equal(page.textContent, "", "the page's region doesn't keep its old message");
    assert.equal(dialog.textContent, "In the dialog.");
  });

  test("with no region it does nothing and doesn't throw", () => {
    const { announce, clock } = setup(null);
    announce("Nobody hears this.");
    clock.advance(ANNOUNCE_SETTLE_MS + ANNOUNCE_CLEAR_MS);
  });
});

describe("announce on the server", () => {
  test("does nothing and doesn't throw when there's no document (server rendering)", () => {
    assert.equal(typeof document, "undefined");
    assert.doesNotThrow(() => announceToDocument("Rendered on the server."));
  });
});

describe("markRepeat", () => {
  test("adds an unread no-break space only for a repeat", () => {
    assert.equal(markRepeat("Saved.", false), "Saved.");
    assert.equal(markRepeat("Saved.", true), "Saved. ");
  });
});
