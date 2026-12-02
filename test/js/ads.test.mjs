// Sponsored Products on an SFRA search page: the auction, where each ad ends up, its label and its tracking.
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

const UNITS = { units: [{ adUnit: 7, auth: "a", positions: [1, 3] }], label: "Advertisement" };
const AD_INFO = {
  sponsored: "Advertisement",
  button: "Info about this ad",
  title: "Why you see this ad",
  ok: "Got it",
  unknown: "Not available",
  noTargeting: "No information about you was used.",
  reasons: { SEARCH: "The search terms you typed." },
};
const SEARCH = { pageType: "SEARCH", searchQuery: "bag" };

/** A product tile as SFRA renders it, inside its grid column. */
function tile(pid, name) {
  return `<div class="col-6 col-sm-4">
    <div class="product" data-pid="${pid}">
      <div class="image-container"><a href="/p/${pid}.html"><img class="tile-image" src="/i/${pid}.jpg" alt="${name}"></a></div>
      <div class="tile-body">
        <div class="pdp-link"><a class="link" href="/p/${pid}.html">${name}</a></div>
        <div class="price"><span class="value">10,00 €</span></div>
        <button class="btn add-to-cart" data-pid="${pid}">Add to cart</button>
      </div>
    </div>
  </div>`;
}

const grid = (pids) => `<div class="container"><div class="product-grid">${pids.map((p) => tile(p, "Bag " + p)).join("")}</div></div>`;

/** What Irios-Cards answers: the storefront's own tile for each advertised product. */
const cards = (ids) => ids.map((id) => `<div data-irios-card="${id}">${tile(id, "Ad " + id)}</div>`).join("");

function productAd(adUnitId, productId, position) {
  return {
    adUnitId,
    position,
    advertiserName: "Aboca",
    brandName: "Aboca",
    targetingTypes: ["SEARCH"],
    native: {
      product: { id: String(productId), name: "Ad " + productId, clickUrl: "/p/" + productId + ".html", imageUrl: "/i/" + productId + ".jpg" },
      trackingUrls: { loadTrackingUrl: "https://t/load", viewTrackingUrl: "https://t/view", clickTrackingUrl: "https://t/click" },
    },
  };
}

/** Id of each visible row of the grid, with "*" if it is an ad. */
const shown = () =>
  [...document.querySelectorAll(".product-grid > div")]
    .filter((el) => el.style.display !== "none")
    .map((el) => el.querySelector("[data-pid]").getAttribute("data-pid") + (el.classList.contains("irios-sponsored") ? "*" : ""));

describe("Sponsored Products in the search results", () => {
  it("places each ad at its position, with the storefront's own tile", async () => {
    const page = storefront({
      config: { page: SEARCH, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: grid(["1", "2", "3"]),
      ads: () => [productAd(7, "47", 0), productAd(7, "5", 1)],
      cards,
    });
    await settle(50);

    expect(page.auctions[0]).toMatchObject({ pageType: "SEARCH", searchQuery: "bag" });
    expect(page.auctions[0].adUnits).toEqual([{ id: 7, auth: "a", type: "product", maxAds: 2 }]);
    expect(shown()).toEqual(["47*", "1", "5*", "2", "3"]);
  });

  it("the same product among the results is not shown twice", async () => {
    storefront({
      config: { page: SEARCH, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: grid(["1", "2", "3"]),
      ads: () => [productAd(7, "2", 0)],
      cards,
    });
    await settle(50);

    expect(shown()).toEqual(["2*", "1", "3"]);
  });

  it("the ad is labelled and offers «About this ad», with who paid for it", async () => {
    storefront({
      config: { page: SEARCH, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: grid(["1", "2"]),
      ads: () => [productAd(7, "47", 0)],
      cards,
    });
    await settle(50);

    const label = document.querySelector(".irios-sponsored .irios-sponsored-label");
    expect(label.textContent).toContain("Advertisement");
    label.querySelector(".irios-ad-info").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const dialog = document.querySelector(".irios-ad-info-overlay");
    expect(dialog.textContent).toContain("Why you see this ad");
    expect(dialog.textContent).toContain("The search terms you typed.");
    expect(dialog.textContent).toContain("Aboca");
    dialog.querySelector("button.btn[data-close]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(document.querySelector(".irios-ad-info-overlay")).toBeNull();
  });

  it("tracks load, view and click, but not the add to cart", async () => {
    const page = storefront({
      config: { page: SEARCH, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: grid(["1"]),
      ads: () => [productAd(7, "47", 0)],
      cards,
    });
    await settle(50);

    const loads = page.tracked.filter((u) => u["tracking-load"]);
    const clicks = page.tracked.filter((u) => u["tracking-click"]);
    expect(loads).toHaveLength(1);
    expect(loads[0]["tracking-view"]).toBe("https://t/view");
    expect(clicks.length).toBeGreaterThan(0);
    expect(clicks.every((u) => u.element.tagName === "A")).toBe(true);
  });

  it("with consent the auction waits for it and goes with the shopper's identifiers", async () => {
    const uids = [{ namespace: "CRM", uid: "00001" }];
    const page = storefront({
      config: { page: SEARCH, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids },
      contextDelay: 40,
      scripts: ["ad-info", "ads"],
      body: grid(["1", "2"]),
      ads: () => [productAd(7, "47", 0)],
      cards,
    });
    await settle(50);

    expect(page.auctions).toHaveLength(1);
    expect(page.auctions[0].consent).toEqual({ gdpr: true });
    expect(page.auctions[0].uids).toEqual(uids);
    expect(page.auctions[0].sessionId).toBeTruthy();
  });

  it("without consent the ad is still requested, but contextual", async () => {
    const page = storefront({
      config: { page: SEARCH, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: false, uids: [] },
      scripts: ["ad-info", "ads"],
      body: grid(["1", "2"]),
      ads: () => [productAd(7, "47", 0)],
      cards,
    });
    await settle(50);

    expect(page.auctions[0].consent).toEqual({ gdpr: false });
    expect(page.auctions[0].uids).toEqual([]);
    expect(page.auctions[0].sessionId).toBeUndefined();
    expect(shown()).toEqual(["47*", "1", "2"]);
  });

  it("reveals the results even when there are no ads", async () => {
    document.documentElement.classList.add("irios-waiting");
    storefront({
      config: { page: SEARCH, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: grid(["1"]),
      ads: () => [],
      cards,
    });
    await settle(50);

    expect(document.documentElement.classList.contains("irios-waiting")).toBe(false);
  });

  it("on a page that is not a search there is no auction", async () => {
    const page = storefront({
      config: { page: { pageType: "CATEGORY", category: ["Bags"] }, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: grid(["1", "2"]),
      ads: () => [productAd(7, "47", 0)],
      cards,
    });
    await settle(50);

    expect(page.auctions).toEqual([]);
    expect(shown()).toEqual(["1", "2"]);
  });

  it("a storefront that names its grid differently is adapted from Business Manager", async () => {
    const body = `<div class="my-grid"><div class="my-tile"><div class="product" data-pid="1"><a href="/p/1.html">One</a></div></div></div>`;
    const page = storefront({
      config: { page: SEARCH, sponsored: UNITS, adInfo: AD_INFO, selectors: { grid: ".my-grid", item: ".my-tile" } },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body,
      ads: () => [productAd(7, "47", 0)],
      cards: (ids) => ids.map((id) => `<div data-irios-card="${id}"><div class="my-tile"><div class="product" data-pid="${id}"><a href="/p/${id}.html">Ad</a></div></div></div>`).join(""),
    });
    await settle(50);

    expect(page.auctions).toHaveLength(1);
    expect(document.querySelector(".my-grid > .irios-sponsored")).not.toBeNull();
  });
});

describe("Sponsored Products in the search box", () => {
  it("one ad at the top of the suggestions, as a copy of a suggestion", async () => {
    const page = storefront({
      config: { page: { pageType: "" }, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: `<input class="search-field" name="q" value="bag"><div class="suggestions-wrapper"></div>`,
      ads: () => [productAd(7, "47", 0)],
      cards,
    });
    await settle(20);

    const wrapper = document.querySelector(".suggestions-wrapper");
    wrapper.innerHTML = `<div class="suggestions"><div class="product-suggestions">
      <div class="item"><a href="/p/1.html"><img src="/i/1.jpg" alt="One"><span class="name">One</span></a></div>
    </div></div>`;
    await settle(400);

    // The ad unit with the lowest position, asking for a single ad
    expect(page.auctions[0]).toMatchObject({ pageType: "SEARCH_BAR", searchQuery: "bag" });
    expect(page.auctions[0].adUnits).toEqual([{ id: 7, auth: "a", type: "product", maxAds: 1 }]);
    const ad = document.querySelector(".suggestions .irios-sponsored");
    expect(ad).not.toBeNull();
    expect(ad.previousElementSibling).toBeNull(); // at the top
    expect(ad.querySelector("a").getAttribute("href")).toBe("/p/47.html");
    expect(ad.querySelector(".name").textContent).toBe("Ad 47");
    expect(ad.querySelector(".irios-sponsored-label")).not.toBeNull();
  });

  it("the suggestions stay hidden while their ad is on the way, and show with it", async () => {
    storefront({
      config: { page: { pageType: "" }, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: `<input class="search-field" name="q" value="bag"><div class="suggestions-wrapper"></div>`,
      ads: () => [productAd(7, "47", 0)],
      cards,
    });
    await settle(20);

    document.querySelector(".suggestions-wrapper").innerHTML = `<div class="suggestions"><div class="product-suggestions">
      <div class="item"><a href="/p/1.html"><img src="/i/1.jpg" alt="One"><span class="name">One</span></a></div>
    </div></div>`;
    await settle(5);
    const panel = document.querySelector(".suggestions");
    expect(panel.style.opacity).toBe("0");

    await settle(400);
    expect(document.querySelector(".suggestions .irios-sponsored")).not.toBeNull();
    expect(panel.style.opacity).toBe("");
  });

  it("without an ad the suggestions show anyway, after at most 600 ms", async () => {
    storefront({
      config: { page: { pageType: "" }, sponsored: UNITS, adInfo: AD_INFO },
      context: { consent: true, uids: [] },
      scripts: ["ad-info", "ads"],
      body: `<input class="search-field" name="q" value="bag"><div class="suggestions-wrapper"></div>`,
      ads: () => new Promise(() => {}),
      cards,
    });
    await settle(20);

    document.querySelector(".suggestions-wrapper").innerHTML = `<div class="suggestions"><div class="product-suggestions">
      <div class="item"><a href="/p/1.html"><span class="name">One</span></a></div>
    </div></div>`;
    await settle(5);
    const panel = document.querySelector(".suggestions");
    expect(panel.style.opacity).toBe("0");

    await settle(700);
    expect(panel.style.opacity).toBe("");
    expect(document.querySelector(".suggestions .irios-sponsored")).toBeNull();
  });
});
