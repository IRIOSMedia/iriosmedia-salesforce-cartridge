// "sfra" consent mode (Consent = SFRA tracking consent in the site's IRIOS Media preferences): IRIOS Media follows the
// answer to SFRA's own tracking consent dialog. Before answering and after "No": no IRIOS tracker, no events, no
// uids. After "Yes": the tracker starts on the same page (no reload) and the page's events go out; it stays on in the
// next pages. Run it alone (E2E_SPEC=consent-sfra.spec.mjs e2e/run.sh) with the site in "sfra" mode.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const STUB = readFileSync(new URL("./irios-stub.js", import.meta.url), "utf8");

let trackerLoads;

test.beforeEach(async ({ page }) => {
  trackerLoads = 0;
  await page.route("https://shop.irios.test/**", (route) => {
    const url = route.request().url();
    if (url.endsWith("irios-tracker.js")) {
      trackerLoads += 1;
    }
    return url.endsWith(".js")
      ? route.fulfill({ contentType: "application/javascript", body: STUB })
      : route.fulfill({ status: 204, body: "" });
  });
});

const events = (page) => page.evaluate(() => (window.__irios ? window.__irios.events : []));
const contextAnswer = (page) =>
  page.evaluate(() => {
    const cfg = JSON.parse(document.getElementById("irios-config").textContent);
    return fetch(cfg.urls.context, { credentials: "same-origin" }).then((r) => r.json());
  });
const dialog = (page) => page.locator("#consent-tracking");

test("before answering SFRA's dialog: no tracker, no events, no uids", async ({ page }) => {
  await page.goto("Search-Show?q=shirt");
  await expect(dialog(page)).toBeVisible();
  await page.waitForTimeout(3000);
  expect((await page.evaluate(() => JSON.parse(document.getElementById("irios-config").textContent))).consentMode).toBe("sfra");
  expect(trackerLoads).toBe(0);
  expect(await events(page)).toEqual([]);
  expect(await contextAnswer(page)).toMatchObject({ consent: false, uids: [] });
});

test("Yes: the tracker starts on the same page and its events go out, and it stays on", async ({ page }) => {
  await page.goto("Search-Show?q=shirt");
  await dialog(page).getByRole("button", { name: "Yes" }).click();
  await expect.poll(() => trackerLoads, { timeout: 15000 }).toBe(1);
  await expect
    .poll(async () => (await events(page)).map((e) => e.id), { timeout: 15000 })
    .toEqual(expect.arrayContaining(["page-view", "search"]));
  expect((await events(page))[0]).toMatchObject({ storeId: "42", consent: { gdpr: true } });
  expect(await contextAnswer(page)).toMatchObject({ consent: true });

  await page.goto("Search-Show?cgid=mens-clothing-shorts");
  await expect(dialog(page)).toBeHidden();
  await expect.poll(async () => (await events(page)).map((e) => e.id), { timeout: 15000 }).toContain("category-view");
});

test("No: nothing, also on the next pages", async ({ page }) => {
  await page.goto("Search-Show?q=shirt");
  await dialog(page).getByRole("button", { name: "No" }).click();
  await page.waitForTimeout(3000);
  expect(trackerLoads).toBe(0);
  expect(await events(page)).toEqual([]);

  await page.goto("Search-Show?cgid=mens-clothing-shorts");
  await expect(dialog(page)).toBeHidden();
  await page.waitForTimeout(3000);
  expect(trackerLoads).toBe(0);
  expect(await events(page)).toEqual([]);
  expect(await contextAnswer(page)).toMatchObject({ consent: false, uids: [] });
});
