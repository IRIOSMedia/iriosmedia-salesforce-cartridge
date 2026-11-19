// Display placements: where each automatic position ends up, the single auction for the whole page, the label and
// the rule that without what its page type requires nothing is requested.
import { describe, expect, it } from "vitest";
import { settle, storefront } from "./harness.mjs";

const AD_INFO = { sponsored: "Advertisement", button: "Info", title: "Why you see this ad", ok: "Got it", unknown: "Not available", reasons: {} };

const placement = (tag, position, extra = {}) => ({ tag, position, id: 31, auth: "b", format: "image", type: "banner", device: "all", ...extra });

const CATEGORY = { pageType: "CATEGORY", category: ["Bags"] };

const listing = () => `<div class="container">
  <div class="refinement-bar"><div class="refinements">Filtros</div></div>
  <div class="product-grid">
    <div class="col"><div class="product" data-pid="1"></div></div>
    <div class="col"><div class="product" data-pid="2"></div></div>
    <div class="col"><div class="product" data-pid="3"></div></div>
  </div>
  <div class="show-more">More</div>
</div>`;

const bannerAd = (adUnitId) => ({ adUnitId, advertiserName: "Aboca", brandName: "Aboca", targetingTypes: [], banner: { width: 300, height: 250 } });

describe("Display placements", () => {
  it("the placement at the top of the listing goes right above the grid, after its count and sorting", async () => {
    storefront({
      config: { page: CATEGORY, display: [placement("top", "category_before_products")], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(80);

    const slot = document.querySelector(".irios-banner");
    expect(slot.nextElementSibling.matches(".product-grid")).toBe(true);
    expect(slot.querySelector("script").text).toContain("__iriosSfccBanners.render(31)");
  });

  it("with consent the auction waits for it and goes with the shopper's identifiers", async () => {
    const uids = [{ namespace: "CRM", uid: "00001" }];
    const page = storefront({
      config: { page: CATEGORY, display: [placement("top", "category_before_products")], adInfo: AD_INFO },
      context: { consent: true, uids },
      contextDelay: 40,
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(80);

    expect(page.auctions).toHaveLength(1);
    expect(page.auctions[0].consent).toEqual({ gdpr: true });
    expect(page.auctions[0].uids).toEqual(uids);
  });

  it("the placement at the end of the listing goes after the grid and its controls", async () => {
    const page = storefront({
      config: { page: CATEGORY, display: [placement("bottom", "category_after_products")], adInfo: AD_INFO, displayInGridAfter: 2 },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(80);

    const slot = document.querySelector(".irios-banner");
    expect(slot.previousElementSibling.className).toBe("show-more");
    expect(page.auctions[0]).toMatchObject({ pageType: "CATEGORY", category: ["Bags"] });
    expect(page.auctions[0].adUnits).toEqual([{ id: 31, auth: "b", type: "banner" }]);
    // The IRIOS loader renders into the parent of the script, so each slot gets its own render()
    expect(slot.querySelector("script").text).toContain("__iriosSfccBanners.render(31)");
  });

  it("the placement inside the listing goes after the Nth product, full width", async () => {
    storefront({
      config: { page: CATEGORY, display: [placement("grid", "category_in_grid")], adInfo: AD_INFO, displayInGridAfter: 2 },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    const item = document.querySelector(".irios-banner-grid-item");
    expect([...document.querySelector(".product-grid").children].indexOf(item)).toBe(2);
    expect(item.querySelector(".irios-banner")).not.toBeNull();
  });

  it("the sidebar placement goes at the end of the sidebar, below the filters", async () => {
    storefront({
      config: { page: CATEGORY, display: [placement("side", "category_sidebar")], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    expect(document.querySelector(".refinement-bar").lastElementChild.className).toContain("irios-banner");
  });

  it("category positions are not placed on the search results, though SFRA uses the same grid there", async () => {
    const page = storefront({
      config: {
        page: { pageType: "SEARCH", searchQuery: "camera" },
        display: [placement("top", "category_before_products"), placement("side", "category_sidebar", { device: "desktop" })],
        adInfo: AD_INFO,
      },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(80);

    expect(document.querySelector(".irios-banner")).toBeNull();
    expect(page.auctions).toHaveLength(0);
  });

  it("a position that does not exist on this page shows nothing", async () => {
    const page = storefront({
      config: { page: CATEGORY, display: [placement("product", "product_before_description")], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    expect(document.querySelector(".irios-banner")).toBeNull();
    expect(page.auctions).toEqual([]);
  });

  it("a placement for another device is not requested", async () => {
    const page = storefront({
      config: { page: CATEGORY, display: [placement("mobile", "category_sidebar", { device: "mobile" })], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    // jsdom is 1024 px wide: a desktop
    expect(document.querySelector(".irios-banner")).toBeNull();
    expect(page.auctions).toEqual([]);
  });

  it("a slot placed by hand is completed with the ad unit of its tag", async () => {
    const page = storefront({
      config: { page: { pageType: "MERCHANDISING" }, display: [placement("marcas", "")], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: `<div class="irios-banner" data-tag="marcas"></div><div class="irios-banner" data-tag="otro"></div>`,
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    const slots = document.querySelectorAll(".irios-banner");
    expect(slots).toHaveLength(1); // the one whose tag is not configured is removed
    expect(slots[0].getAttribute("data-ad-unit")).toBe("31");
    expect(page.auctions[0].pageType).toBe("MERCHANDISING");
  });

  it("without the category its page type requires, nothing is requested", async () => {
    const page = storefront({
      config: { page: { pageType: "CATEGORY", category: [] }, display: [placement("side", "category_sidebar")], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    expect(page.auctions).toEqual([]);
    expect(document.querySelector(".irios-banner script")).toBeNull();
  });

  it("the label with «About this ad» only when IRIOS answered with an ad", async () => {
    storefront({
      config: { page: CATEGORY, display: [placement("side", "category_sidebar"), placement("bottom", "category_after_products")], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    const labels = document.querySelectorAll(".irios-banner .irios-sponsored-label");
    expect(labels).toHaveLength(2); // both slots share the ad unit, which did answer
    expect(labels[0].textContent).toContain("Advertisement");
    expect(labels[0].querySelector(".irios-ad-info")).not.toBeNull();
  });
});
