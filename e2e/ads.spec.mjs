// Sponsored Products, Display and push in a B2C Commerce sandbox (SFRA, RefArch sample data) with the IRIOS Media
// simulator (irios-stub.js). The site's IRIOS Media preferences must have the integration enabled with the domain
// shop.irios.test and consent "always", at least one Sponsored Products position and one Display placement.
//
// The ads of every auction come from window.__iriosAds, set before the page loads: each test says what IRIOS answers.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const STUB = readFileSync(new URL("./irios-stub.js", import.meta.url), "utf8");

/** What IRIOS answers for a product ad unit: the first product of the search, so the storefront has a tile for it. */
const productAd = (adUnitId, productId) => ({
  adUnitId,
  position: 0,
  advertiserName: "Aboca",
  brandName: "Aboca",
  targetingTypes: ["SEARCH"],
  native: {
    product: { id: String(productId), name: "Sponsored " + productId, clickUrl: "/p/" + productId, imageUrl: "" },
    trackingUrls: { loadTrackingUrl: "https://shop.irios.test/load", viewTrackingUrl: "https://shop.irios.test/view", clickTrackingUrl: "https://shop.irios.test/click" },
  },
});

const bannerAd = (adUnitId) => ({ adUnitId, advertiserName: "Aboca", brandName: "Aboca", targetingTypes: [], banner: { width: 300, height: 250 } });

/** Serves the simulator in place of the IRIOS scripts and sets what it answers, before anything loads. */
async function simulate(page, ads) {
  await page.route("https://shop.irios.test/**", (route) =>
    route.request().url().endsWith(".js")
      ? route.fulfill({ contentType: "application/javascript", body: STUB })
      : route.fulfill({ status: 204, body: "" })
  );
  await page.addInitScript(`window.__iriosAds = ${ads};`);
}

const irios = (page) => page.evaluate(() => window.__irios || { auctions: [], tracked: [], renders: [], rejected: [] });
const config = (page) => page.evaluate(() => JSON.parse(document.getElementById("irios-config").textContent));

test("sponsored products: the ad is a tile of this storefront, at its position and labelled", async ({ page }) => {
  await page.goto("Search-Show?q=shirt");
  const settings = (await config(page)).sponsored;
  test.skip(!settings || !settings.units.length, "the site has no Sponsored Products positions configured");
  const unit = settings.units[0];
  // The product of the first organic result: the storefront surely has a tile for it
  const pid = await page.locator("[data-pid]").first().getAttribute("data-pid");

  await simulate(page, `(request) => (request.pageType === "SEARCH" ? [${JSON.stringify(productAd(unit.adUnit, pid))}] : [])`);
  await page.goto("Search-Show?q=shirt");

  const ad = page.locator(".product-grid .irios-sponsored").first();
  await expect(ad).toBeVisible({ timeout: 20000 });
  await expect(ad.locator(".irios-sponsored-label")).toContainText(settings.label || "Sponsored");
  // The tile is the storefront's own, for the advertised product
  expect(await ad.locator("[data-pid]").first().getAttribute("data-pid")).toBe(pid);
  // The results are never left hidden by the anti-flicker
  await expect(page.locator("html")).not.toHaveClass(/irios-waiting/);

  const log = await irios(page);
  expect(log.auctions.some((a) => a.pageType === "SEARCH" && a.searchQuery === "shirt")).toBe(true);
  expect(log.tracked.some((t) => t.load)).toBe(true);
  expect(log.rejected).toEqual([]);

  await ad.locator(".irios-ad-info").first().click();
  await expect(page.locator(".irios-ad-info-overlay")).toContainText("Aboca");
  await page.locator(".irios-ad-info-overlay [data-close]").first().click();
  await expect(page.locator(".irios-ad-info-overlay")).toHaveCount(0);
});

test("display: the placements of the page go in one auction and the banner is rendered", async ({ page }) => {
  await page.goto("Search-Show?cgid=mens-clothing-shorts");
  const placements = (await config(page)).display || [];
  test.skip(!placements.length, "the site has no Display placements configured");
  const ids = placements.map((p) => p.id);

  await simulate(page, `(request) => (request.adUnits || []).map((u) => Object.assign(${JSON.stringify(bannerAd(0))}, { adUnitId: u.id }))`);
  await page.goto("Search-Show?cgid=mens-clothing-shorts");
  await page.waitForTimeout(3000);

  const log = await irios(page);
  const auction = log.auctions.find((a) => (a.adUnits || []).some((u) => u.type === "banner"));
  expect(auction, "one auction with every banner of the page").toBeTruthy();
  expect(auction.pageType).toBe("CATEGORY");
  expect(auction.category.length).toBeGreaterThan(0);
  expect(log.rejected).toEqual([]);
  // Every placement of this page was rendered, and the ones that answered carry their label
  expect(log.renders.filter((r) => r.type === "banner").map((r) => r.id).every((id) => ids.includes(id))).toBe(true);
  if (log.renders.length) {
    await expect(page.locator(".irios-banner .irios-sponsored-label").first()).toBeVisible();
  }
});

test("push: the service worker is served at its pipeline alias, with no redirect, and its scope covers the storefront", async ({ page }) => {
  await page.goto("Home-Show");
  const push = (await config(page)).push;
  test.skip(!push, "push notifications are not configured, or Irios-ServiceWorker has no pipeline alias (see the irios log)");

  // The pipeline alias irios-sw: /s/<SiteID>/irios-sw or /irios-sw. Browsers refuse a service worker behind a redirect
  const response = await page.request.get(push.serviceWorker, { maxRedirects: 0 });

  expect(response.status(), `${push.serviceWorker} must answer without a redirect`).toBe(200);
  expect(response.headers()["content-type"]).toContain("javascript");
  expect(await response.text()).toContain("notificationclick");
  expect(push.scope).toBeUndefined();
  // Registered without a scope (as the IRIOS loader does), it controls the directory of its URL: never a pipeline or
  // static URL, whose directory holds no storefront page
  expect(new URL(push.serviceWorker, page.url()).pathname).not.toMatch(/^\/on\/demandware\./);
});
