import { gql, type StorefrontApi } from "@shopify/hydrogen";

import { normalizeMenu, withNewArrivals, type NavItem } from "~/lib/menu";
import { withoutMissingPolicies } from "~/lib/policy";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { SHOP_CACHE } from "~/lib/storefront-cache";
import { normalizeStorefrontShop, type StorefrontShop } from "~/lib/storefront-shop";

export const ROOT_LAYOUT_QUERY = gql(`
  query RootLayout($country: CountryCode, $language: LanguageCode)
  @inContext(country: $country, language: $language) {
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
    mainMenu: menu(handle: "pawven-main-menu") {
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
    footerShopMenu: menu(handle: "pawven-footer-shop") {
      items {
        ...NavMenuItem
      }
    }
    footerHelpMenu: menu(handle: "pawven-footer-help") {
      items {
        ...NavMenuItem
      }
    }
  }

  fragment NavMenuItem on MenuItem {
    id
    title
    url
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
  const layoutResult = await storefrontClient.graphql(ROOT_LAYOUT_QUERY, { cache: SHOP_CACHE });

  if (layoutResult.errors) {
    console.error(
      `Root layout query failed: ${layoutResult.errors.map(({ message }) => message).join("\n")}`,
    );
  }

  // Upstream error details are logged above, not exposed through the boundary.
  if (!layoutResult.data) throw new Error("Root layout data is unavailable.");

  const { shop, localization, mainMenu, footerShopMenu, footerHelpMenu } = layoutResult.data;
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
      main: withNewArrivals(menuItems(mainMenu)),
      footerShop: menuItems(footerShopMenu),
      footerHelp: menuItems(footerHelpMenu),
    },
  };
}
