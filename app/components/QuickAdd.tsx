// Quick add for products with options, on phones. A product card's bag button opens a sheet to choose
// a size or colour and add it, without leaving the page. There's one sheet, in the root layout, and
// its code (`QuickAddSheet.tsx`) loads once the page is idle. Before then, without JavaScript, or
// if the options can't load, the shopper gets the product page instead.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useLocation } from "react-router";

import type { ProductCardData } from "~/components/ProductCard";
import { closeDialog, openDialogFromLinkClick } from "~/lib/cart-drawer";
import { QUICK_ADD_SHEET_ID } from "~/lib/quick-add";

import { lazyPart, WhenIdle } from "./WhenIdle";

type OpenQuickAdd = (event: MouseEvent<HTMLAnchorElement>, product: ProductCardData) => void;

const QuickAddContext = createContext<OpenQuickAdd | null>(null);

/** Opens the sheet from a link to the product page. `null` outside the layout: the link works. */
export function useQuickAdd(): OpenQuickAdd | null {
  return useContext(QuickAddContext);
}

const QuickAddSheet = lazyPart(() =>
  import("./QuickAddSheet").then((module) => module.QuickAddSheet),
);

/** Wraps the layout, so any product card can open the sheet, and renders the sheet itself. */
export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [product, setProduct] = useState<ProductCardData | null>(null);
  // Counts openings, so opening the same product again loads fresh stock and prices.
  const [opened, setOpened] = useState(0);
  const { pathname, search } = useLocation();

  // The sheet is in the layout, so the browser's Back button would leave it over another page, or
  // over the same collection with other filters.
  useEffect(() => closeDialog(QUICK_ADD_SHEET_ID), [pathname, search]);

  const open = useCallback<OpenQuickAdd>((event, chosen) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // Safari doesn't focus a tapped link, and closing the sheet returns focus to what had it.
    event.currentTarget.focus({ preventScroll: true });
    // Rendered first, so the dialog already has its name when it opens.
    flushSync(() => {
      setProduct(chosen);
      setOpened((count) => count + 1);
    });
    // Does nothing if the sheet's code isn't here yet, so the link goes to the product page.
    openDialogFromLinkClick(event, QUICK_ADD_SHEET_ID);
  }, []);

  return (
    <QuickAddContext value={open}>
      {children}
      {/* Drawn with no product at first, which loads its code, so the first tap can open it. */}
      <WhenIdle>
        <QuickAddSheet key={opened} product={product} />
      </WhenIdle>
    </QuickAddContext>
  );
}
