// Display placements: where each automatic position ends up, the single auction for the whole page, the label and
// the rule that without what its page type requires nothing is requested.
import { describe, expect, it } from "vitest";
import { settle, storefront } from "./harness.mjs";

const AD_INFO = { sponsored: "Advertisement", button: "Info", title: "Why you see this ad", ok: "Got it", unknown: "Not available", reasons: {} };

const placement = (tag, position, extra = {}) => ({ tag, position, id: 31, auth: "b", format: "image", type: "banner", device: "all", ...extra });

const CATEGORY = { pageType: "CATEGORY", category: ["Bags"] };

const listing = () => `<div class="container">
  <div class="refinement-bar"><div class="refinements">Filters</div></div>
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
      config: { page: { pageType: "MERCHANDISING" }, display: [placement("brands", "")], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: `<div class="irios-banner" data-tag="brands"></div><div class="irios-banner" data-tag="other"></div>`,
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    const slots = document.querySelectorAll(".irios-banner");
    expect(slots).toHaveLength(1); // the one whose tag is not configured is removed
    expect(slots[0].getAttribute("data-ad-unit")).toBe("31");
    expect(page.auctions[0].pageType).toBe("MERCHANDISING");
  });

  it("a spot placed by hand with a desktop and a mobile placement shows only the one of the device", async () => {
    const spot = () => [placement("brands", "", { device: "desktop" }), placement("brands-mobile", "", { id: 32, auth: "m", device: "mobile" })];
    const body = `<div class="irios-banner" data-tag="brands"></div><div class="irios-banner" data-tag="brands-mobile"></div>`;
    const desktop = storefront({
      config: { page: { pageType: "MERCHANDISING" }, display: spot(), adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body,
      ads: () => [bannerAd(31)],
    });
    await settle(50);
    expect([...document.querySelectorAll(".irios-banner")].map((s) => s.getAttribute("data-tag"))).toEqual(["brands"]);
    expect(desktop.auctions[0].adUnits).toEqual([{ id: 31, auth: "b", type: "banner" }]);

    await withWidth(375, async () => {
      const mobile = storefront({
        config: { page: { pageType: "MERCHANDISING" }, display: spot(), adInfo: AD_INFO },
        context: { consent: true, uids: [] },
        scripts: ["ad-info", "display"],
        body,
        ads: () => [bannerAd(32)],
      });
      await settle(50);
      expect([...document.querySelectorAll(".irios-banner")].map((s) => s.getAttribute("data-tag"))).toEqual(["brands-mobile"]);
      expect(mobile.auctions[0].adUnits).toEqual([{ id: 32, auth: "m", type: "banner" }]);
    });
  });

  it("a spot placed by hand only for the other device is removed", async () => {
    await withWidth(375, async () => {
      const page = storefront({
        config: { page: { pageType: "MERCHANDISING" }, display: [placement("brands", "", { device: "desktop" })], adInfo: AD_INFO },
        context: { consent: true, uids: [] },
        scripts: ["ad-info", "display"],
        body: `<div class="irios-banner" data-tag="brands"></div>`,
        ads: () => [bannerAd(31)],
      });
      await settle(50);
      expect(document.querySelector(".irios-banner")).toBeNull();
      expect(page.auctions).toEqual([]);
    });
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

  const HOME = { pageType: "HOMEPAGE" };
  const homePage = () => `<header>Menu</header>
<div role="main" id="maincontent">
  <div class="home-main-homepage"><div class="hero">Hero</div></div>
  <div class="container home-categories homepage">Categories</div>
  <div class="container home-product-tiles homepage">Products</div>
</div>
<footer>Footer</footer>`;
  const homePlacements = () => [
    placement("home-main", "home_main", { device: "desktop" }),
    placement("home-main-mobile", "home_main", { id: 32, device: "mobile" }),
    placement("home-secondary", "home_secondary", { id: 33 }),
  ];
  const withWidth = async (width, run) => {
    const before = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true, writable: true });
    try {
      await run();
    } finally {
      Object.defineProperty(window, "innerWidth", { value: before, configurable: true, writable: true });
    }
  };

  it("the home page has no automatic position: a placement saved with an old home position places nothing by itself", async () => {
    const page = storefront({
      config: { page: HOME, display: homePlacements(), adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: homePage(),
      ads: () => [bannerAd(31)],
    });
    await settle(50);

    expect(document.querySelector(".irios-banner")).toBeNull();
    expect(page.auctions).toEqual([]);
  });

  const handPlaced = () => homePage().replace(
    '<div class="home-main-homepage"><div class="hero">Hero</div></div>',
    '<div class="home-main-homepage"><div class="hero">Hero</div></div>' +
      '<div class="irios-banner" data-tag="home-main"></div><div class="irios-banner" data-tag="home-main-mobile"></div>',
  );
  const manualHome = () => [
    placement("home-main", "", { device: "desktop" }),
    placement("home-main-mobile", "", { id: 32, device: "mobile" }),
  ];

  it("placed by hand where the merchant wants (below the hero): on a computer only the desktop one", async () => {
    const page = storefront({
      config: { page: HOME, display: manualHome(), adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: handPlaced(),
      ads: () => [bannerAd(31)],
    });
    await settle(80);

    const slots = document.querySelectorAll(".irios-banner");
    expect([...slots].map((slot) => slot.getAttribute("data-tag"))).toEqual(["home-main"]); // jsdom is a desktop
    expect(document.querySelector(".hero").parentNode.nextElementSibling).toBe(slots[0]);
    expect(page.auctions).toHaveLength(1);
    expect(page.auctions[0]).toMatchObject({ pageType: "HOMEPAGE" });
    expect(page.auctions[0].adUnits.map((unit) => unit.id)).toEqual([31]);
  });

  it("placed by hand: on a phone only the mobile one", async () => {
    await withWidth(375, async () => {
      const page = storefront({
        config: { page: HOME, display: manualHome(), adInfo: AD_INFO },
        context: { consent: true, uids: [] },
        scripts: ["ad-info", "display"],
        body: handPlaced(),
        ads: () => [bannerAd(32)],
      });
      await settle(80);

      const slots = document.querySelectorAll(".irios-banner");
      expect([...slots].map((slot) => slot.getAttribute("data-tag"))).toEqual(["home-main-mobile"]);
      expect(page.auctions[0].adUnits.map((unit) => unit.id)).toEqual([32]);
    });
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

describe("Display: creative wider than the room the theme leaves", () => {
  // jsdom has no layout: the creative is 728×90 and the slot as wide as the test says
  function sizes(room) {
    const proto = window.HTMLElement.prototype;
    const saved = ["offsetWidth", "offsetHeight", "scrollWidth", "clientWidth"].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)]);
    const creative = (el) => el.classList.contains("creative");
    Object.defineProperty(proto, "offsetWidth", { configurable: true, get() { return creative(this) ? 728 : 0; } });
    Object.defineProperty(proto, "scrollWidth", { configurable: true, get() { return creative(this) ? 728 : 0; } });
    Object.defineProperty(proto, "offsetHeight", { configurable: true, get() { return creative(this) ? 90 : 0; } });
    Object.defineProperty(proto, "clientWidth", { configurable: true, get() { return this.classList.contains("irios-banner") ? room : 0; } });
    return () => saved.forEach(([k, d]) => (d ? Object.defineProperty(proto, k, d) : delete proto[k]));
  }

  async function bannerIn(room) {
    const restore = sizes(room);
    storefront({
      config: { page: CATEGORY, display: [placement("bottom", "category_after_products")], adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "display"],
      body: listing(),
      ads: () => [{ ...bannerAd(31), banner: { width: 728, height: 90 } }],
    });
    await settle(50);
    // What the loader renders: the creative at its own size, after the label
    const slot = document.querySelector(".irios-banner");
    const creative = document.createElement("div");
    creative.className = "creative";
    slot.appendChild(creative);
    await settle(10);
    return { slot, creative, restore };
  }

  it("is scaled down to the room, from the slot's left edge, and gives back the height it no longer takes", async () => {
    const { slot, creative, restore } = await bannerIn(674);
    expect(creative.style.transform).toBe(`scale(${674 / 728})`);
    expect(creative.style.transformOrigin).toBe("top left");
    expect(creative.style.alignSelf).toBe("flex-start");
    expect(creative.style.marginBottom).toBe("-7px");
    expect(slot.querySelector(".irios-sponsored-label").style.width).toBe("674px");
    restore();
  });

  it("is never scaled up: with room to spare it stays at its own size", async () => {
    const { slot, creative, restore } = await bannerIn(1000);
    expect(creative.style.transform).toBe("");
    expect(creative.style.marginBottom).toBe("");
    expect(slot.querySelector(".irios-sponsored-label").style.width).toBe("728px");
    restore();
  });
});
