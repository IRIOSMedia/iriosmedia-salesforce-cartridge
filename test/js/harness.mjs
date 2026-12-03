// Runs the storefront JS (static/default/js/*.js) in jsdom with a given configuration and Irios-Context answer.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, vi } from "vitest";
import jQueryFactory from "jquery";

// From the repo root (npm test): in jsdom import.meta.url is not a file URL
const DIR = "cartridges/int_irios/cartridge/static/default/js/";
const source = (name) => readFileSync(resolve(DIR + name), "utf8");

// jsdom does not load external scripts: the IRIOS tracker and loader "load" at once, and what they are asked to do
// is recorded so the tests can check it.
function fakeScripts({ sent, auctions, ads, tracked, rendered }) {
  const append = document.head.appendChild.bind(document.head);
  document.head.appendChild = (node) => {
    const result = append(node);
    if (node.tagName === "SCRIPT" && /irios-tracker\.js$/.test(node.src)) {
      window.IriosEvent = function (events) {
        sent.push(...events);
      };
      setTimeout(() => node.onload && node.onload(), 0);
    }
    if (node.tagName === "SCRIPT" && /irios-loader\.js$/.test(node.src)) {
      window.IriosLoader = function (request) {
        // Like irios-loader.js: an auction with a banner, video or product ad unit needs a valid language
        const pushOnly = (request.adUnits || []).every((u) => u.type === "push");
        if (!pushOnly && (typeof request.language !== "string" || !/^[a-z]{2,3}(-[A-Z]{2,3})?$/.test(request.language))) {
          auctions.rejected = (auctions.rejected || 0) + 1;
          throw new TypeError("language is mandatory unless all adUnits are push");
        }
        auctions.push(request);
        this.getAds = (adUnit) =>
          Promise.resolve((ads(request) || []).filter((ad) => Number(ad.adUnitId) === Number(adUnit)));
        this.render = (adUnit) => rendered.push(Number(adUnit));
      };
      window.IriosTracker = function (units) {
        tracked.push(...units);
      };
      setTimeout(() => node.onload && node.onload(), 0);
    }
    return result;
  };
}

/**
 * @param {object} options - the page to build
 * @param {object} options.config - what the afterFooter hook prints in #irios-config
 * @param {object|Function} options.context - the Irios-Context answer
 * @param {number} options.contextDelay - ms Irios-Context takes to answer (in a real store it can come after the
 *   IRIOS loader, which is cached)
 * @param {boolean|string} options.jquery - whether the storefront has jQuery (SFRA does); "late" defines it after
 *   irios.js ran and before DOMContentLoaded, as SFRA's deferred main.js does in a real store
 * @param {string} options.body - the HTML of the page
 * @param {string[]} options.scripts - the other storefront files to run, besides irios.js
 * @param {Function} options.ads - the ads IRIOS answers with, given the auction request
 * @param {Function} options.cards - the HTML Irios-Cards answers with, given the requested ids
 * @returns {object} what the page did
 */
// Each page leaves its own observers watching (the live search watches document.body): without disconnecting them,
// the ones of a previous test would react to the next test's page.
const observers = [];
const NativeObserver = globalThis.MutationObserver;
globalThis.MutationObserver = window.MutationObserver = class extends NativeObserver {
  constructor(callback) {
    super(callback);
    observers.push(this);
  }
};

// …and when the file ends, so none of them is left watching a jsdom that is being torn down
afterAll(() => observers.splice(0).forEach((observer) => observer.disconnect()));

export function storefront({
  config,
  context = { consent: false, uids: [] },
  contextDelay = 0,
  jquery = false,
  body = "",
  scripts = [],
  ads = () => [],
  cards = null,
  before = null,
}) {
  observers.splice(0).forEach((observer) => observer.disconnect());
  document.head.innerHTML = "";
  document.body.innerHTML = body;
  document.documentElement.className = "";
  document.cookie.split(";").forEach((c) => {
    document.cookie = c.split("=")[0].trim() + "=; Max-Age=0; path=/";
  });
  ["IriosSfcc", "IriosSfccAdInfo", "IriosSfccAds", "IriosSfccDisplay", "IriosSfccPush", "IriosEvent", "IriosLoader", "IriosTracker"].forEach(
    (name) => delete window[name],
  );
  // jsdom runs a <script> added to the page a moment later, so the ones of the previous page may still run: they
  // check that their loader is there, and here it is not any more
  delete window.__iriosSfccBanners;
  delete window.__iriosSfccPush;
  delete window.__iriosSfccContext;
  // With a global window (jsdom) the jquery module is jQuery itself; otherwise, a factory
  const $ = jQueryFactory.fn ? jQueryFactory : jQueryFactory(window);
  $(document).off(); // handlers of the previous test's page
  $(document.body).off();
  window.jQuery = jquery === true ? $ : undefined;
  delete document.readyState; // a previous "late" page
  if (jquery === "late") {
    Object.defineProperty(document, "readyState", { value: "interactive", configurable: true });
  }
  const sent = [];
  const auctions = [];
  const tracked = [];
  const rendered = [];
  fakeScripts({ sent, auctions, ads, tracked, rendered });
  const requests = [];
  // Every fetch with its options and the cookies the page had when it was made
  const calls = [];
  window.fetch = vi.fn((url, options) => {
    requests.push(url);
    calls.push({ url, options: options || {}, cookies: document.cookie });
    if (cards && String(url).indexOf("/Irios-Cards") === 0) {
      const ids = new URL(String(url), "https://store.test").searchParams.get("ids").split(",");
      return Promise.resolve({ ok: true, text: () => Promise.resolve(cards(ids)) });
    }
    const answer = typeof context === "function" ? context() : context;
    const response = { ok: true, json: () => Promise.resolve(answer), text: () => Promise.resolve("") };
    return contextDelay ? new Promise((done) => setTimeout(() => done(response), contextDelay)) : Promise.resolve(response);
  });
  const node = document.createElement("script");
  node.type = "application/json";
  node.id = "irios-config";
  node.textContent = JSON.stringify({
    jsDomain: "shop.irios.test",
    storeId: 42,
    consentMode: "sfra",
    consentCookie: "irios_consent",
    language: "es-ES",
    page: { pageType: "" },
    urls: { context: "/Irios-Context", cards: "/Irios-Cards" },
    ...config,
  });
  document.body.appendChild(node);
  // What the page did before the storefront JS ran (e.g. the <head> of templates/irios/head.isml)
  if (before) before(window);
  window.eval(source("irios.js"));
  scripts.forEach((name) => window.eval(source("irios-" + name + ".js")));
  if (jquery === "late") {
    window.jQuery = $;
    document.dispatchEvent(new window.Event("DOMContentLoaded"));
    delete document.readyState;
  }
  return {
    requests,
    calls,
    sent,
    auctions,
    tracked,
    rendered,
    scripts: () => [...document.head.querySelectorAll("script")].map((s) => s.src),
  };
}

// Long enough for the fake scripts to "load" and their promises to settle, also when the files run in parallel and
// the machine is busy: a tighter wait made the events test fail now and then for no reason of its own.
export const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
