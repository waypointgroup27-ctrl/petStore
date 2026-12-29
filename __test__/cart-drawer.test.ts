// Opening the header's dialogs from links that also work without JavaScript (`lib/cart-drawer.ts`).
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

class FakeDialog {
  open = false;
  showModal() {
    if (this.open) throw new Error("showModal() throws on a dialog that's already open");
    this.open = true;
  }
  close() {
    this.open = false;
  }
}

const elements = new Map<string, unknown>();
Object.assign(globalThis, {
  HTMLDialogElement: FakeDialog,
  document: {
    readyState: "complete",
    getElementById: (id: string) => elements.get(id) ?? null,
    addEventListener: () => {},
  },
});
after(() => {
  Reflect.deleteProperty(globalThis, "document");
  Reflect.deleteProperty(globalThis, "HTMLDialogElement");
});

// After the globals: the module looks for `document` when it loads.
const { CART_DRAWER_ID, closeCartDrawer, openCartDrawer, openDialogFromLinkClick } =
  await import("../app/lib/cart-drawer.ts");

let cart = new FakeDialog();
beforeEach(() => {
  cart = new FakeDialog();
  elements.clear();
  elements.set(CART_DRAWER_ID, cart);
});

/** Clicks a link that opens the cart, and says whether the browser would still follow it. */
function click(change: Partial<MouseEvent> = {}): { followed: boolean } {
  let followed = true;
  openDialogFromLinkClick(
    {
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      ...change,
      preventDefault: () => {
        followed = false;
      },
    },
    CART_DRAWER_ID,
  );
  return { followed };
}

test("a plain click opens the drawer instead of following the link", () => {
  assert.deepEqual(click(), { followed: false });
  assert.equal(cart.open, true);
});

test("a click for a new tab or window follows the link", () => {
  for (const change of [
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
  ]) {
    assert.deepEqual(click(change), { followed: true }, JSON.stringify(change));
    assert.equal(cart.open, false);
  }
});

test("without the dialog, the link still works", () => {
  elements.clear();
  assert.deepEqual(click(), { followed: true });
  elements.set(CART_DRAWER_ID, { showModal: () => assert.fail("not a dialog") });
  assert.deepEqual(click(), { followed: true });
});

test("opening an open drawer and closing a missing one do nothing", () => {
  openCartDrawer();
  assert.doesNotThrow(openCartDrawer);
  assert.equal(cart.open, true);
  closeCartDrawer();
  assert.equal(cart.open, false);
  elements.clear();
  assert.doesNotThrow(closeCartDrawer);
});
