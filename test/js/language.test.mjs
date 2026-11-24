// Language of every auction: irios-loader.js rejects a banner, video or product auction without a valid language
// (es or es-ES). Every auction takes the site's (#irios-config language, from the request locale); a locale not in that
// format is fixed and, without any language, the auction is skipped instead of failing.
import { describe, expect, it } from "vitest";
import { settle, storefront } from "./harness.mjs";

const AD_INFO = { sponsored: "Advertisement", button: "Info", title: "Why you see this ad", ok: "Got it", unknown: "Not available", reasons: {} };
const DISPLAY = [
  { tag: "home", position: "", id: 31, auth: "b", format: "image", type: "banner", device: "all" },
  { tag: "home-video", position: "", id: 32, auth: "c", format: "video", type: "video", device: "all" },
];
const BANNERS = '<div class="irios-banner" data-tag="home"></div><div class="irios-banner" data-tag="home-video"></div>';
const SEARCH = { pageType: "SEARCH", searchQuery: "bag" };
const UNITS = { units: [{ adUnit: 7, auth: "a", positions: [1] }], label: "Advertisement" };
const GRID = '<div class="container"><div class="product-grid"><div class="col"><div class="product" data-pid="1"></div></div></div></div>';

function home(language) {
  return storefront({
    config: { language, page: { pageType: "HOMEPAGE" }, display: DISPLAY, adInfo: AD_INFO },
    scripts: ["ad-info", "display"],
    body: BANNERS,
  });
}

function search(language) {
  return storefront({ config: { language, page: SEARCH, sponsored: UNITS, adInfo: AD_INFO }, scripts: ["ad-info", "ads"], body: GRID });
}

describe("auction language", () => {
  it("banner and video auctions carry the site's language", async () => {
    const page = home("es-ES");
    await settle(80);
    expect(page.auctions).toHaveLength(1);
    expect(page.auctions[0].language).toBe("es-ES");
    expect(page.auctions[0].adUnits.map((u) => u.type).sort()).toEqual(["banner", "video"]);
  });

  it.each([
    ["es_ES", "es-ES"],
    ["es-es", "es-ES"],
    ["es_419", "es"],
    ["ca", "ca"],
  ])("a locale %s goes to the auction as %s", async (locale, expected) => {
    const page = home(locale);
    await settle(80);
    expect(page.auctions[0].language).toBe(expected);
  });

  it.each([[null], [undefined], [""], ["default"]])("without a usable language (%s) no banner auction and nothing throws", async (language) => {
    const page = home(language);
    await settle(80);
    expect(page.auctions).toHaveLength(0);
    expect(page.auctions.rejected).toBeUndefined();
  });

  it("Sponsored Products use the same language, and skip the auction without one", async () => {
    const page = search("es-ES");
    await settle(80);
    expect(page.auctions[0]).toMatchObject({ language: "es-ES", adUnits: [{ type: "product" }] });

    const none = search(null);
    await settle(80);
    expect(none.auctions).toHaveLength(0);
    expect(none.auctions.rejected).toBeUndefined();
  });
});
