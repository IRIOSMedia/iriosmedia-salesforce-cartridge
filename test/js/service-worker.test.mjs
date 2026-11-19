// The push service worker (the source Irios-ServiceWorker prints, scripts/irios/serviceWorker.js): what it shows,
// what it calls and what it opens.
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const serviceWorker = require("../../cartridges/int_irios/cartridge/scripts/irios/serviceWorker.js");

let listeners;
let self;
let fetch;

/** Runs the service worker of this store in its own global scope, with a fake `self`. */
function load(storeName = "My Shop") {
  listeners = {};
  fetch = vi.fn(() => Promise.resolve({ ok: true }));
  self = {
    addEventListener: (type, listener) => { listeners[type] = listener; },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(() => Promise.resolve()), openWindow: vi.fn(() => Promise.resolve({ focus: vi.fn() })) },
    registration: { showNotification: vi.fn(() => Promise.resolve()) },
  };
  runInNewContext(serviceWorker.source(storeName), { self, fetch, Promise, String });
}

/** Dispatches an event with this payload; returns what it gave to waitUntil. */
function dispatch(type, extra) {
  const waited = [];
  listeners[type]({ waitUntil: (p) => waited.push(p), ...extra });
  return waited;
}

const push = (payload) => dispatch("push", { data: payload === undefined ? null : { json: () => payload } });

beforeEach(() => load());

describe("push service worker", () => {
  it("installs at once and takes the open pages", () => {
    dispatch("install");
    expect(self.skipWaiting).toHaveBeenCalled();
    expect(dispatch("activate")).toHaveLength(1);
    expect(self.clients.claim).toHaveBeenCalled();
  });

  it("only listens to push, notificationclick and its own life cycle: it intercepts no request", () => {
    expect(Object.keys(listeners).sort()).toEqual(["activate", "install", "notificationclick", "push"]);
  });

  it("shows an IRIOS notification (tit, bdy, img, icn, bdg, tag) with versioned images", async () => {
    const waited = push({ tit: "Sale", bdy: "Up to 50%", img: "https://cdn.test/a.jpg", icn: "https://cdn.test/i.png?s=1",
      bdg: "https://cdn.test/b.png", tag: 7, url: "https://irios.test/click" });
    await Promise.all(waited);

    expect(self.registration.showNotification).toHaveBeenCalledWith("Sale", {
      body: "Up to 50%",
      image: "https://cdn.test/a.jpg?v=1",
      icon: "https://cdn.test/i.png?s=1&v=1",
      badge: "https://cdn.test/b.png?v=1",
      tag: "7",
      renotify: true,
      requireInteraction: true,
      data: { url: "https://irios.test/click" },
    });
  });

  it("also the classic format (title, body, image, icon)", () => {
    push({ title: "Hello", body: "World", image: "https://cdn.test/a.jpg", icon: "https://cdn.test/i.png" });

    const [title, options] = self.registration.showNotification.mock.calls[0];
    expect(title).toBe("Hello");
    expect(options).toMatchObject({ body: "World", image: "https://cdn.test/a.jpg?v=1", icon: "https://cdn.test/i.png?v=1", badge: undefined, tag: "irios" });
  });

  it("without a title, the store name; without a payload, or a null one, too", () => {
    push({});
    expect(self.registration.showNotification.mock.calls[0][0]).toBe("My Shop");
    expect(self.registration.showNotification.mock.calls[0][1].body).toBe("");

    load("");
    push(undefined);
    push(null);
    expect(self.registration.showNotification.mock.calls.map((c) => c[0])).toEqual(["Store", "Store"]);
  });

  it("a store name cannot close its string: quotes, backslashes, </script> and line separators stay text", () => {
    const name = 'Shop "A" \\ </script>\u2028\u2029\n';
    load(name);
    push({});
    expect(self.registration.showNotification.mock.calls[0][0]).toBe(name);
  });

  it("tells IRIOS the notification was shown (ntf), only to an https address and without cookies", async () => {
    await Promise.all(push({ tit: "a", ntf: "https://irios.test/shown" }));
    expect(fetch).toHaveBeenCalledWith("https://irios.test/shown", { cache: "no-store", credentials: "omit" });

    push({ tit: "a", ntf: "http://irios.test/shown" });
    push({ tit: "a", ntf: "javascript:alert(1)" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("a failed ping does not stop the notification", async () => {
    fetch.mockImplementation(() => Promise.reject(new Error("offline")));
    const waited = push({ tit: "a", ntf: "https://irios.test/shown" });
    await expect(Promise.all(waited)).resolves.toBeDefined();
    expect(self.registration.showNotification).toHaveBeenCalled();
  });

  it("a payload that is not JSON shows nothing", () => {
    const waited = dispatch("push", { data: { json: () => { throw new SyntaxError("bad"); } } });
    expect(waited).toHaveLength(0);
    expect(self.registration.showNotification).not.toHaveBeenCalled();
  });

  it("a tap closes the notification and opens only an https link", async () => {
    const close = vi.fn();
    await Promise.all(dispatch("notificationclick", { notification: { close, data: { url: "https://irios.test/click" } } }));
    expect(close).toHaveBeenCalled();
    expect(self.clients.openWindow).toHaveBeenCalledWith("https://irios.test/click");

    for (const data of [{ url: "http://irios.test/click" }, { url: "javascript:alert(1)" }, {}, undefined]) {
      expect(dispatch("notificationclick", { notification: { close, data } })).toHaveLength(0);
    }
    expect(self.clients.openWindow).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(5);
  });

  it("no window to focus: nothing breaks", async () => {
    self.clients.openWindow.mockImplementation(() => Promise.resolve(null));
    await expect(Promise.all(dispatch("notificationclick", { notification: { close: vi.fn(), data: { url: "https://irios.test/c" } } })))
      .resolves.toEqual([null]);
  });
});
