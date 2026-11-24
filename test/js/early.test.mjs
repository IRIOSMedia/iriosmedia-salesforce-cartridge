// Ads sooner: the <head> asks for the context (templates/irios/head.isml) and irios-loader.js is fetched while the
// consent is being read on a page that will request ads.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { settle, storefront } from "./harness.mjs";

const HEAD = readFileSync(resolve("cartridges/int_irios/cartridge/templates/default/irios/head.isml"), "utf8");
// The inline script of the template, run as the browser runs it: with its data-context attribute
const HEAD_SCRIPT = HEAD.match(/<script data-context="[^"]*">([\s\S]*?)<\/script>/)[1];

function runHead(url = "/Irios-Context") {
  const script = document.createElement("script");
  script.setAttribute("data-context", url);
  Object.defineProperty(document, "currentScript", { configurable: true, get: () => script });
  try {
    window.eval(HEAD_SCRIPT);
  } finally {
    delete document.currentScript;
  }
}

const CATEGORY = { pageType: "CATEGORY", category: ["Bags"] };
const placement = (tag, position, extra = {}) => ({ tag, position, id: 31, auth: "b", format: "image", type: "banner", device: "all", ...extra });
const loaderRequested = (page) => page.scripts().some((src) => /irios-loader\.js$/.test(src));

describe("the context asked from the <head>", () => {
  it("the template preconnects and its script asks Irios-Context once; the storefront JS uses that answer", async () => {
    expect(HEAD).toContain('<link rel="preconnect" href="${pdict.iriosOrigin}" />');
    let asked = 0;
    const page = storefront({
      context: () => {
        asked++;
        return { consent: true, uids: [] };
      },
      before: () => {
        runHead();
        expect(asked, "already asked from the <head>").toBe(1);
      },
    });
    await settle();

    expect(asked).toBe(1);
    expect(page.requests).toEqual(["/Irios-Context"]);
    expect(page.scripts()).toEqual(["https://shop.irios.test/v1/irios-tracker.js"]);
  });

  it("a failed request from the <head> is asked again, as before", async () => {
    const page = storefront({
      context: { consent: true, uids: [] },
      before: (w) => (w.__iriosSfccContext = Promise.resolve(null)),
    });
    await settle();

    expect(page.requests).toEqual(["/Irios-Context"]);
    expect(page.scripts()).toEqual(["https://shop.irios.test/v1/irios-tracker.js"]);
  });
});

describe("irios-loader.js is fetched while the consent is read", () => {
  it("on a category page with an automatic position: before the context answers, and still one auction", async () => {
    const page = storefront({
      config: { page: CATEGORY, display: [placement("plp-top", "category_before_products")] },
      context: { consent: false, uids: [] },
      contextDelay: 100,
      scripts: ["ad-info", "display"],
      body: '<div class="container"><div class="product-grid"><div class="col"><div class="product" data-pid="1"></div></div></div></div>',
    });
    expect(loaderRequested(page), "before the context answer").toBe(true);
    await settle(200);
    expect(page.auctions).toHaveLength(1);
    expect(page.scripts().filter((src) => /irios-loader\.js$/.test(src))).toHaveLength(1);
  });

  it("not on a page without ads: no placement of its type, or only one for the other device", () => {
    const home = storefront({
      config: { page: { pageType: "HOMEPAGE" }, display: [placement("plp-top", "category_before_products")] },
      scripts: ["ad-info", "display"],
    });
    expect(loaderRequested(home)).toBe(false);

    window.innerWidth = 375;
    const other = storefront({
      config: { page: { pageType: "HOMEPAGE" }, display: [placement("home-main", "", { device: "desktop" })] },
      scripts: ["ad-info", "display"],
      body: '<div class="irios-banner" data-tag="home-main"></div>',
    });
    expect(loaderRequested(other)).toBe(false);
    window.innerWidth = 1024;
  });

  it("on a search with Sponsored Products", () => {
    const page = storefront({
      config: {
        page: { pageType: "SEARCH", searchQuery: "bag" },
        sponsored: { units: [{ adUnit: 7, auth: "a", positions: [1] }] },
      },
      scripts: ["ad-info", "ads"],
    });
    expect(loaderRequested(page)).toBe(true);
  });
});
