// iriosConsentMode "google_consent_mode": the store's cookie banner sets Google Consent Mode v2, and the storefront JS
// reads its consent commands from window.dataLayer. Yes = ad_storage granted, neither ad_user_data nor
// ad_personalization denied. Only an "update" (the shopper's answer) can withdraw a stored answer.
import { afterEach, describe, expect, it } from "vitest";
import { settle, storefront } from "./harness.mjs";

const UID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const config = { consentMode: "google_consent_mode", urls: { context: "/Irios-Context", cards: "/Irios-Cards", revoke: "/Irios-Revoke" } };

// Each page reads dataLayer every second: the pages of earlier tests must stop
const intervals = [];
const nativeSetInterval = window.setInterval.bind(window);
window.setInterval = (...args) => {
  const id = nativeSetInterval(...args);
  intervals.push(id);
  return id;
};
afterEach(() => {
  intervals.splice(0).forEach((id) => clearInterval(id));
  delete window.dataLayer;
});

/** gtag() as Google's snippet defines it: pushes its arguments object to dataLayer */
function gtag(w, ...args) {
  w.dataLayer = w.dataLayer || [];
  (function () {
    w.dataLayer.push(arguments);
  }).apply(null, args);
}

describe("Google Consent Mode v2", () => {
  it("the shopper's update granting ad_storage is stored and the context is asked again", async () => {
    let consent = false;
    const page = storefront({ config, context: () => ({ consent, uids: [] }), before: (w) => gtag(w, "consent", "default", { ad_storage: "denied" }) });
    await settle();
    expect(document.cookie).not.toContain("irios_consent");

    consent = true;
    gtag(window, "consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
    await settle(1100);

    expect(document.cookie).toContain("irios_consent=1");
    expect(page.requests.filter((url) => url === "/Irios-Context")).toHaveLength(2);
  });

  it("ad_personalization denied is a no", async () => {
    storefront({ config, before: (w) => gtag(w, "consent", "update", { ad_storage: "granted", ad_personalization: "denied" }) });
    await settle();

    expect(document.cookie).toContain("irios_consent=0");
  });

  it("a default that denies, set again on every page before the banner applies the kept answer, is not a withdrawal", async () => {
    const page = storefront({
      config,
      context: { consent: true, uids: [] },
      before: (w) => {
        w.document.cookie = "irios_consent=1; path=/";
        w.document.cookie = `irs1P=fc:${UID}; path=/`;
        gtag(w, "consent", "default", { ad_storage: "denied" });
      },
    });
    await settle();

    expect(document.cookie).toContain("irios_consent=1");
    expect(page.calls.filter((call) => call.url === "/Irios-Revoke")).toHaveLength(0);
  });

  it("an update denying after a yes withdraws: Irios-Revoke while the IRIOS cookie is still there", async () => {
    let consent = true;
    const page = storefront({ config, context: () => ({ consent, uids: [] }), before: (w) => (w.document.cookie = "irios_consent=1; path=/") });
    await settle();
    document.cookie = `irs1P=fc:${UID}; path=/`;

    consent = false;
    gtag(window, "consent", "update", { ad_storage: "denied" });
    await settle(1100);

    expect(document.cookie).toContain("irios_consent=0");
    const revoke = page.calls.filter((call) => call.url === "/Irios-Revoke");
    expect(revoke).toHaveLength(1);
    expect(revoke[0].cookies).toContain(`irs1P=fc:${UID}`);
  });

  it("an answer another tab stored is never overwritten with this page's older one: this page follows it", async () => {
    let consent = true;
    const page = storefront({
      config,
      context: () => ({ consent, uids: [] }),
      before: (w) => gtag(w, "consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" }),
    });
    await settle(1100);
    expect(document.cookie).toContain("irios_consent=1");
    expect(window.IriosSfcc._internal.state.consent).toBe(true);
    document.cookie = `irs1P=fc:${UID}; path=/`;
    const context = () => page.requests.filter((url) => url === "/Irios-Context").length;
    const asked = context();

    // Another tab of the same browser: the shopper rejected there (the cookie is shared)
    consent = false;
    document.cookie = "irios_consent=0; path=/";
    await settle(2100);

    expect(document.cookie).toContain("irios_consent=0");
    expect(context()).toBe(asked + 1);
    expect(window.IriosSfcc._internal.state.consent).toBe(false);
    expect(page.calls.filter((call) => call.url === "/Irios-Revoke")).toHaveLength(1);
    await settle(1100);
    expect(document.cookie).toContain("irios_consent=0");
    expect(context()).toBe(asked + 1);
    expect(page.calls.filter((call) => call.url === "/Irios-Revoke")).toHaveLength(1);
  });

  it("a default that grants is a yes when there is no answer yet; a regional deny wins", async () => {
    storefront({ config, before: (w) => gtag(w, "consent", "default", { ad_storage: "granted" }) });
    await settle();
    expect(document.cookie).toContain("irios_consent=1");

    delete window.dataLayer;
    storefront({
      config,
      before: (w) => {
        gtag(w, "consent", "default", { ad_storage: "denied", region: ["ES"] });
        gtag(w, "consent", "default", { ad_storage: "granted" });
      },
    });
    await settle();
    expect(document.cookie).not.toContain("irios_consent=1");
  });

  it("setConsent does nothing in this mode", async () => {
    storefront({ config });
    await settle();

    window.IriosSfcc.setConsent(true);

    expect(document.cookie).not.toContain("irios_consent");
  });
});
