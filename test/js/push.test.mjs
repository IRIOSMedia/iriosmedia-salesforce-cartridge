// Push notifications: when the shopper is invited, when not, and what happens when consent is withdrawn.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { settle, storefront } from "./harness.mjs";

const PUSH = { id: 9, auth: "p", trigger: "after_pages", afterPages: 2, repeatDays: 30, serviceWorker: "/s/RefArch/irios-sw" };

// vitest's jsdom does not give the page a localStorage, and push remembers there when it last asked
if (!window.localStorage) {
  const kept = new Map();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => (kept.has(key) ? kept.get(key) : null),
      setItem: (key, value) => kept.set(key, String(value)),
      removeItem: (key) => kept.delete(key),
      clear: () => kept.clear(),
    },
  });
}

let registered;
let unsubscribed;
let subscription;

beforeEach(() => {
  registered = [];
  unsubscribed = 0;
  subscription = { unsubscribe: () => { unsubscribed += 1; return Promise.resolve(true); } };
  window.sessionStorage.clear();
  window.localStorage.clear();
  navigator.serviceWorker = {
    register: vi.fn((url, options) => {
      registered.push({ url, options });
      return Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(subscription) } });
    }),
    getRegistration: vi.fn(() => Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(subscription) } })),
  };
  window.PushManager = function () {};
  window.Notification = { permission: "default" };
});

const page = (config, context = { consent: true, uids: [] }) =>
  storefront({ config: { page: { pageType: "CATEGORY", category: ["Bags"] }, push: PUSH, ...config }, context, scripts: ["ad-info", "push"] });

describe("push notifications", () => {
  it("after the configured pages of the visit, and only once per visit", async () => {
    page({});
    await settle(30);
    expect(registered).toHaveLength(0); // first page

    page({});
    await settle(30);
    expect(registered).toHaveLength(1);
    expect(registered[0].url).toBe(PUSH.serviceWorker);
    // Registered exactly as the IRIOS loader does: no scope (the directory of the path), or there would be two
    // registrations and navigator.serviceWorker.ready would not be the one the loader subscribes with
    expect(registered[0].options).toBeUndefined();
    expect(navigator.serviceWorker.register.mock.calls[0]).toEqual([PUSH.serviceWorker]);
    expect(typeof window.__iriosSfccPush.render).toBe("function");

    page({});
    await settle(30);
    expect(registered).toHaveLength(1); // already tried in this visit
  });

  it("never on a sensitive page: the subscription carries the shopper's identifiers", async () => {
    window.sessionStorage.setItem("irios_push_pages", "5");
    page({ page: { pageType: "PRODUCT_DETAIL", category: ["Health"], sensitive: true } });
    await settle(30);
    expect(registered).toHaveLength(0);
  });

  it("without consent the shopper is not invited", async () => {
    page({}, { consent: false, uids: [] });
    page({}, { consent: false, uids: [] });
    await settle(30);
    expect(registered).toHaveLength(0);
  });

  it("blocked in the browser: nothing", async () => {
    window.Notification = { permission: "denied" };
    page({});
    page({});
    await settle(30);
    expect(registered).toHaveLength(0);
  });

  it("an invitation left unanswered is repeated on the next visit", async () => {
    page({});
    page({});
    await settle(30);
    expect(registered).toHaveLength(1);
    expect(window.localStorage.getItem("irios_push_asked")).toBeNull();

    window.sessionStorage.clear(); // another visit
    page({});
    page({});
    await settle(30);
    expect(registered).toHaveLength(2);
  });

  it("if the shopper said no, not again until the configured days have passed", async () => {
    window.Notification = { permission: "default", requestPermission: () => Promise.resolve("default") };
    page({});
    page({});
    await settle(30);
    // «NO» in the IRIOS invitation
    const popup = document.createElement("div");
    popup.innerHTML = '<div class="push-notification-popup__button push-notification-popup__button_no">NO</div>';
    document.body.appendChild(popup);
    popup.firstChild.click();
    expect(Number(window.localStorage.getItem("irios_push_asked"))).toBeGreaterThan(0);

    window.sessionStorage.clear(); // another visit
    page({});
    page({});
    await settle(30);
    expect(registered).toHaveLength(1);

    // The browser's prompt, opened by the IRIOS loader after «YES», counts as an answer too
    window.localStorage.clear();
    await window.Notification.requestPermission();
    expect(Number(window.localStorage.getItem("irios_push_asked"))).toBeGreaterThan(0);

    window.sessionStorage.clear();
    window.localStorage.setItem("irios_push_asked", String(Date.now() - 31 * 24 * 3600 * 1000));
    page({});
    page({});
    await settle(30);
    expect(registered).toHaveLength(2);
  });

  it("with the after-purchase trigger, only on the confirmation page", async () => {
    page({ push: { ...PUSH, trigger: "after_purchase" } });
    await settle(30);
    expect(registered).toHaveLength(0);

    page({ push: { ...PUSH, trigger: "after_purchase" }, page: { pageType: "CONFIRMATION" } });
    await settle(30);
    expect(registered).toHaveLength(1);
  });

  it("consent withdrawn: the subscription of this browser is cancelled", async () => {
    let consent = true;
    storefront({
      config: { page: { pageType: "CATEGORY", category: ["Bags"] }, push: PUSH, consentMode: "external" },
      context: () => ({ consent, uids: [] }),
      scripts: ["ad-info", "push"],
    });
    await settle(30);
    consent = false;
    window.IriosSfcc.setConsent(false);
    await settle(30);

    expect(unsubscribed).toBe(1);
    // The path is always inside its own scope: its registration is found from any page of the storefront
    expect(navigator.serviceWorker.getRegistration).toHaveBeenCalledWith(PUSH.serviceWorker);
  });
});
