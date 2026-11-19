// End-to-end flow in a B2C Commerce sandbox (SFRA, RefArch sample data) with the IRIOS Media simulator
// (irios-stub.js, served in place of the IRIOS scripts). The site's IRIOS Media preferences must have the integration
// enabled with the domain shop.irios.test and consent "always". It browses, adds to the cart and enters the checkout:
// no payment, no order.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const STUB = readFileSync(new URL("./irios-stub.js", import.meta.url), "utf8");

/**
 * SFRA asks for tracking consent in a dialog that covers the page: the test shopper declines, with the same request as
 * the dialog's "No" (a POST with the page's CSRF token). IRIOS Media consent is "always" in these tests.
 */
async function declineTracking(page) {
  await page.evaluate(async () => {
    const dialog = document.querySelector("#consent-tracking, .tracking-consent");
    const holder = document.querySelector("[data-reject][data-token]") || dialog;
    if (!holder) {
      return;
    }
    const body = new URLSearchParams({ [holder.getAttribute("data-tokenName")]: holder.getAttribute("data-token") });
    await fetch(holder.getAttribute("data-reject"), { method: "POST", body, headers: { "X-Requested-With": "XMLHttpRequest" } });
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto("Home-Show");
  await declineTracking(page);
  await page.route("https://shop.irios.test/**", (route) =>
    route.request().url().endsWith(".js")
      ? route.fulfill({ contentType: "application/javascript", body: STUB })
      : route.fulfill({ status: 204, body: "" })
  );
});

const irios = (page) => page.evaluate(() => window.__irios || { events: [], auctions: [], rejected: [] });
const eventsOf = async (page, id) => {
  await page.waitForTimeout(1500);
  return (await irios(page)).events.filter((e) => e.id === id);
};
const config = (page) => page.evaluate(() => JSON.parse(document.getElementById("irios-config").textContent));

test("browsing: page types and events with the store id as text, the session and consent", async ({ page }) => {
  await page.goto("Home-Show");
  expect((await config(page)).page).toEqual({ pageType: "HOMEPAGE" });
  const [view] = await eventsOf(page, "page-view");
  expect(view).toMatchObject({ storeId: "42", consent: { gdpr: true } });
  expect(view.sessionId).toBeTruthy();

  await page.goto("Search-Show?q=shirt");
  expect((await config(page)).page).toEqual({ pageType: "SEARCH", searchQuery: "shirt" });
  expect(await eventsOf(page, "search")).toEqual([expect.objectContaining({ value: "shirt" })]);

  await page.goto("Search-Show?cgid=mens-clothing-shorts");
  expect((await config(page)).page).toEqual({ pageType: "CATEGORY", category: ["Mens", "Clothing", "Shorts"] });
  expect(await eventsOf(page, "category-view")).toEqual([expect.objectContaining({ value: "Mens > Clothing > Shorts" })]);
});

test("product, add to cart, cart and checkout: product-view (and its variant), add-to-cart, cart-view, checkout-step", async ({ page }) => {
  // To the first product of the listing
  await page.goto("Search-Show?cgid=mens-clothing-shorts");
  const href = await page.locator(".product-tile .pdp-link a, .product-tile a.link").first().getAttribute("href");
  await page.goto(new URL(href, page.url()).href);
  const pdp = await config(page);
  expect(pdp.page.pageType).toBe("PRODUCT_DETAIL");
  expect(pdp.page.category.length).toBeGreaterThan(0);
  expect((await eventsOf(page, "product-view")).length).toBeGreaterThan(0);

  // Choose a variant: the first available color and the first size, as a shopper would
  const color = page.locator("button.color-attribute:not([disabled])").first();
  if (await color.count()) {
    await color.click();
    await page.waitForTimeout(1500);
  }
  // Every variation attribute select (size…, not the quantity): its first real option (the first one is "Select …")
  for (const select of await page.locator(".attributes select:not(.quantity-select)").all()) {
    if ((await select.locator("option").count()) > 1) {
      await select.selectOption({ index: 1 });
      await page.waitForTimeout(2000);
    }
  }
  const variantViews = (await irios(page)).events.filter((e) => e.id === "product-view");
  expect(variantViews.length).toBeGreaterThan(1); // the chosen variant sends its own product-view

  await page.locator("button.add-to-cart:not([disabled])").first().click();
  await expect.poll(async () => (await irios(page)).events.filter((e) => e.id === "add-to-cart").length, { timeout: 20000 }).toBe(1);
  const [add] = (await irios(page)).events.filter((e) => e.id === "add-to-cart");
  expect(add.products[0]).toMatchObject({ quantity: 1 });

  await page.goto("Cart-Show");
  expect((await config(page)).page).toEqual({ pageType: "CHECKOUT" });
  expect((await eventsOf(page, "cart-view")).length).toBe(1);

  await page.goto("Checkout-Begin");
  expect((await config(page)).page).toEqual({ pageType: "CHECKOUT" });
  expect((await eventsOf(page, "checkout-step")).length).toBeGreaterThan(0);
  expect((await irios(page)).rejected).toEqual([]);
});
