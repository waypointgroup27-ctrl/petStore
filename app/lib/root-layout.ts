import { gql, type StorefrontApi, type StorefrontClient } from "@shopify/hydrogen";

import { FALLBACK_DESIGN, mergeDesign, type DesignSettings } from "~/lib/design";
import { normalizeMenu, type NavItem } from "~/lib/menu";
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
    # Store-wide design defaults: Content › Metaobjects › PAWVEN design settings.
    design: metaobject(handle: { type: "pawven_design", handle: "default" }) {
      id
      scheme: field(key: "colour_scheme") { value }
      logoFont: field(key: "logo_font") { value }
      headingFont: field(key: "heading_font") { value }
      bodyFont: field(key: "body_font") { value }
      hero: field(key: "hero_style") { value }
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
  /** Shop policies that exist (have content) in admin, for footer links. */
  policies: { handle: string; title: string }[];
  designDefaults: DesignSettings;
  /** Numeric id of the admin design entry, for the settings page's admin link. */
  designEntryId: string | null;
};

export async function loadRootLayout(
  storefrontClient: Pick<StorefrontClient, "graphql">,
): Promise<RootLayoutLoaderData> {
  const layoutResult = await storefrontClient.graphql(ROOT_LAYOUT_QUERY);

  if (layoutResult.errors) {
    console.error(
      `Root layout query failed: ${layoutResult.errors.map(({ message }) => message).join("\n")}`,
    );
  }

  // Upstream error details are logged above, not exposed through the boundary.
  if (!layoutResult.data) throw new Error("Root layout data is unavailable.");

  const { shop, localization, mainMenu, footerShopMenu, footerHelpMenu, design } =
    layoutResult.data;
  const shopHosts = [shop.primaryDomain.host.toLowerCase()];
  return {
    shopId: shop.id,
    shopInfo: normalizeStorefrontShop(shop),
    currency: localization.country.currency.isoCode,
    policies: [
      shop.privacyPolicy,
      shop.termsOfService,
      shop.refundPolicy,
      shop.shippingPolicy,
    ].flatMap((policy) => (policy ? [{ handle: policy.handle, title: policy.title }] : [])),
    menus: {
      main: normalizeMenu(mainMenu?.items, shopHosts),
      footerShop: normalizeMenu(footerShopMenu?.items, shopHosts),
      footerHelp: normalizeMenu(footerHelpMenu?.items, shopHosts),
    },
    designDefaults: design
      ? mergeDesign(FALLBACK_DESIGN, (field) => design[field]?.value)
      : FALLBACK_DESIGN,
    designEntryId: design?.id.split("/").pop() ?? null,
  };
}
