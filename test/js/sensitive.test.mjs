// Sensitive pages (the merchant's sensitive categories, their products and, if so configured, searches): nothing of
// the page is tracked and its ads go without identifiers, as without consent. Ads are still shown.
import { beforeAll, describe, expect, it } from "vitest";
import { settle, storefront } from "./harness.mjs";

beforeAll(() => {
  // jsdom does no layout: every attached element counts as visible
  Object.defineProperty(window.HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get() {
      return this.isConnected ? this.parentNode : null;
    },
  });
});

const CONSENT = { consent: true, uids: [{ namespace: "CRM", uid: "7" }] };
const UNITS = { units: [{ adUnit: 7, auth: "a", positions: [1] }], label: "Advertisement" };
const AD_INFO = { sponsored: "Advertisement", button: "Info", title: "Why you see this ad", ok: "Got it", unknown: "Not available", reasons: {} };
const CONTEXTUAL = { uids: [], consent: { gdpr: false } };

const tile = (pid) =>
  `<div class="col-6"><div class="product" data-pid="${pid}"><div class="pdp-link"><a class="link" href="/p/${pid}.html">Product ${pid}</a></div></div></div>`;
const grid = (pids) => `<div class="product-grid">${pids.map(tile).join("")}</div>`;
const cards = (ids) => ids.map((id) => `<div data-irios-card="${id}">${tile(id)}</div>`).join("");

function productAd(adUnitId, productId) {
  return {
    adUnitId,
    position: 0,
    advertiserName: "Sample Brand",
    targetingTypes: ["SEARCH"],
    native: {
      product: { id: String(productId), name: "Product " + productId, clickUrl: "/p/" + productId + ".html" },
      trackingUrls: { loadTrackingUrl: "https://t/load", viewTrackingUrl: "https://t/view", clickTrackingUrl: "https://t/click" },
    },
  };
}

describe("sensitive pages: events", () => {
  it("no page-view, no variant product-view and no event of the storefront's own code; the tracker is not loaded", async () => {
    const page = storefront({
      config: { page: { pageType: "CATEGORY", category: ["Health"], sensitive: true }, events: [] },
      context: CONSENT,
      jquery: true,
    });
    await settle();
    window.IriosSfcc.track({ id: "add-to-wishlist", products: [{ id: "p1", quantity: 1 }] });
    window.jQuery(document.body).trigger("product:afterAttributeSelect", {
      data: { product: { id: "v2", productType: "variant", price: { sales: { value: 5 } } } },
    });
    await settle();
    expect(page.sent).toEqual([]);
    expect(page.scripts().some((src) => /irios-tracker\.js$/.test(src))).toBe(false);
  });

  it("a cart change the server checked product by product is still sent", async () => {
    const page = storefront({
      config: { page: { pageType: "PRODUCT_DETAIL", category: ["Health"], sensitive: true } },
      context: CONSENT,
      jquery: true,
    });
    await settle();
    const added = { id: "add-to-cart", products: [{ id: "p1", quantity: 1, price: 4 }] };
    window.jQuery(document).trigger("ajaxSuccess", [{ responseJSON: { iriosEvents: [added] } }]);
    await settle();
    expect(page.sent.map((e) => e.id)).toEqual(["add-to-cart"]);
    expect(page.sent[0].products).toEqual(added.products);
  });

  it("with searches sensitive, a search event of the storefront's own code is not sent on any page", async () => {
    const page = storefront({ config: { page: { pageType: "HOMEPAGE" }, sensitiveSearch: true }, context: CONSENT });
    await settle();
    window.IriosSfcc.track({ id: "search", value: "pollen" });
    window.IriosSfcc.track({ id: "newsletter", value: "footer" });
    await settle();
    expect(page.sent.map((e) => e.id)).toEqual(["page-view", "newsletter"]);
  });
});

describe("sensitive pages: ads", () => {
  it("search results that are sensitive: the ads are shown, requested and tracked without identifiers", async () => {
    const page = storefront({
      config: { page: { pageType: "SEARCH", searchQuery: "pollen", sensitive: true }, sponsored: UNITS, adInfo: AD_INFO },
      context: CONSENT,
      scripts: ["ad-info", "ads"],
      body: grid(["1", "2"]),
      ads: () => [productAd(7, "47")],
      cards,
    });
    await settle(50);

    expect(page.auctions[0]).toMatchObject({ pageType: "SEARCH", ...CONTEXTUAL });
    expect(page.auctions[0].sessionId).toBeUndefined();
    expect(document.querySelector(".product-grid > .irios-sponsored")).not.toBeNull();
    expect(page.tracked.length).toBeGreaterThan(0);
    expect(page.tracked.every((u) => u.uids.length === 0 && u.consent.gdpr === false)).toBe(true);
  });

  it("with searches sensitive, the search box asks for its ad without identifiers on any page", async () => {
    const page = storefront({
      config: { page: { pageType: "" }, sensitiveSearch: true, sponsored: UNITS, adInfo: AD_INFO },
      context: CONSENT,
      scripts: ["ad-info", "ads"],
      body: `<input class="search-field" name="q" value="pollen"><div class="suggestions-wrapper"></div>`,
      ads: () => [productAd(7, "47")],
      cards,
    });
    await settle(20);
    document.querySelector(".suggestions-wrapper").innerHTML = `<div class="suggestions"><div class="product-suggestions">
      <div class="item"><a href="/p/1.html"><span class="name">One</span></a></div></div></div>`;
    await settle(400);

    expect(page.auctions[0]).toMatchObject({ pageType: "SEARCH_BAR", ...CONTEXTUAL });
    expect(document.querySelector(".suggestions .irios-sponsored")).not.toBeNull();
    expect(page.tracked.every((u) => u.uids.length === 0 && u.consent.gdpr === false)).toBe(true);
    // The page's own ads (and events) are not affected
    expect(window.IriosSfcc._internal.adUser()).toMatchObject({ uids: CONSENT.uids, consent: { gdpr: true } });
  });

  it("a Display placement on a sensitive category page is requested without identifiers", async () => {
    const page = storefront({
      config: {
        page: { pageType: "CATEGORY", category: ["Health"], sensitive: true },
        display: [{ tag: "top", position: "category_before_products", id: 31, auth: "b", format: "image", type: "banner", device: "all" }],
        adInfo: AD_INFO,
      },
      context: CONSENT,
      scripts: ["ad-info", "display"],
      body: grid(["1", "2"]),
      ads: () => [{ adUnitId: 31, targetingTypes: [], banner: { width: 300, height: 250 } }],
    });
    await settle(80);

    expect(page.auctions[0]).toMatchObject({ pageType: "CATEGORY", category: ["Health"], ...CONTEXTUAL });
    expect(document.querySelector(".irios-banner")).not.toBeNull();
  });
});
