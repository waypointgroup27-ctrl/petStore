import { gql, type StorefrontApi } from "@shopify/hydrogen";

import {
  FOOTER_HELP_MENU_HANDLE,
  FOOTER_SHOP_MENU_HANDLE,
  MAIN_MENU_HANDLE,
  NEW_ARRIVALS_HANDLE,
  normalizeMenu,
  withNewArrivals,
  type NavItem,
} from "~/lib/menu";
import { withoutMissingPolicies } from "~/lib/policy";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { SHOP_CACHE } from "~/lib/storefront-cache";
import { normalizeStorefrontShop, type StorefrontShop } from "~/lib/storefront-shop";

export const ROOT_LAYOUT_QUERY = gql(`
  query RootLayout(
    $country: CountryCode
    $language: LanguageCode
    $mainMenu: String!
    $footerShopMenu: String!
    $footerHelpMenu: String!
    $newArrivals: String!
  ) @inContext(country: $country, language: $language) {
    shop {
      id
      name
      primaryDomain {
        host
      }
      privacyPolicy {
        handle
        title
      }
      termsOfService {
        handle
        title
      }
      refundPolicy {
        handle
        title
      }
      shippingPolicy {
        handle
        title
      }
      subscriptionPolicy {
        handle
        title
      }
      brand {
        logo {
          alt
          image {
            url
            altText
            width
            height
          }
        }
      }
      paymentSettings {
        acceptedCardBrands
        supportedDigitalWallets
      }
    }
    localization {
      country {
        currency {
          isoCode
        }
      }
    }
    mainMenu: menu(handle: $mainMenu) {
      items {
        ...NavMenuItem
        items {
          ...NavMenuItem
          items {
            ...NavMenuItem
          }
        }
      }
    }
    footerShopMenu: menu(handle: $footerShopMenu) {
      items {
        ...NavMenuItem
      }
    }
    footerHelpMenu: menu(handle: $footerHelpMenu) {
      items {
        ...NavMenuItem
      }
    }
    # Only to tell whether there are any, for the link added in code.
    newArrivals: collection(handle: $newArrivals) {
      products(first: 1) {
        nodes {
          id
        }
      }
    }
  }

  fragment NavMenuItem on MenuItem {
    id
    title
    url
    # Only to tell whether a linked collection has any products.
    resource {
      ... on Collection {
        products(first: 1) {
          nodes {
            id
          }
        }
      }
    }
  }
`);

export type LayoutMenus = {
  main: NavItem[];
  footerShop: NavItem[];
  footerHelp: NavItem[];
};

export type RootLayoutQueryResult = StorefrontApi.ResultOf<typeof ROOT_LAYOUT_QUERY>;

type RootLayoutLoaderData = {
  shopId: string;
  shopInfo: StorefrontShop;
  // Browse events carry no price, so shopify.js reads their currency from
  // window.Shopify.currency.active. The cart tracker only sets that once a cart exists,
  // so the bootstrap needs it up front.
  currency: string;
  menus: LayoutMenus;
  /**
   * Shop policies that exist (have content) in admin: the footer lists them, and nothing links to
   * any other. The menus above already leave out links to the rest.
   */
  policies: { handle: string; title: string }[];
};

/** Loads the shared layout: shop, menus and policies. */
export async function loadRootLayout(
  storefrontClient: CachedStorefrontClient,
): Promise<RootLayoutLoaderData> {
  const layoutResult = await storefrontClient.graphql(ROOT_LAYOUT_QUERY, {
    variables: {
      mainMenu: MAIN_MENU_HANDLE,
      footerShopMenu: FOOTER_SHOP_MENU_HANDLE,
      footerHelpMenu: FOOTER_HELP_MENU_HANDLE,
      newArrivals: NEW_ARRIVALS_HANDLE,
    },
    cache: SHOP_CACHE,
  });

  if (layoutResult.errors) {
    console.error(
      `Root layout query failed: ${layoutResult.errors.map(({ message }) => message).join("\n")}`,
    );
  }

  // Upstream error details are logged above, not exposed through the boundary.
  if (!layoutResult.data) throw new Error("Root layout data is unavailable.");

  const { shop, localization, mainMenu, footerShopMenu, footerHelpMenu, newArrivals } =
    layoutResult.data;
  const hasNewArrivals = (newArrivals?.products.nodes.length ?? 0) > 0;
  const shopHosts = [shop.primaryDomain.host.toLowerCase()];
  const policies = [
    shop.privacyPolicy,
    shop.termsOfService,
    shop.refundPolicy,
    shop.shippingPolicy,
    shop.subscriptionPolicy,
  ].flatMap((policy) => (policy ? [{ handle: policy.handle, title: policy.title }] : []));
  const menuItems = (menu: typeof footerHelpMenu) =>
    withoutMissingPolicies(normalizeMenu(menu?.items, shopHosts), policies);
  return {
    shopId: shop.id,
    shopInfo: normalizeStorefrontShop(shop),
    currency: localization.country.currency.isoCode,
    policies,
    menus: {
      main: withNewArrivals(menuItems(mainMenu), hasNewArrivals),
      footerShop: menuItems(footerShopMenu),
      footerHelp: menuItems(footerHelpMenu),
    },
  };
}
