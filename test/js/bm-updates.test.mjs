import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Business Manager pages IRIOS Media: the new version notice (templates/default/irios/settings.isml has the box, with the
// installed version, the repository and whether to check).

const script = readFileSync(resolve(__dirname, "../../cartridges/bm_irios/cartridge/static/default/js/irios-settings.js"), "utf8");
// vitest's jsdom does not give the page a localStorage, where the notice remembers the last answer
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
const store = window.localStorage;

const REPO = "IRIOSMedia/iriosmedia-salesforce-cartridge";
const RELEASES = `https://github.com/${REPO}/releases`;

function page({ version = "1.0.0", check = "true", repository = REPO } = {}) {
  document.body.innerHTML = `<div id="irios-update" hidden data-version="${version}" data-repository="${repository}" data-check="${check}"></div>`;
  new Function(script)();
  return document.getElementById("irios-update");
}

function answer(body, ok = true) {
  return vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) }));
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe("bm_irios new version notice", () => {
  beforeEach(() => {
    store.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows a newer release with a link to its notes, asking GitHub without referrer nor cookies", async () => {
    const fetch = answer({ tag_name: "v1.2.0", html_url: `${RELEASES}/tag/v1.2.0` });
    vi.stubGlobal("fetch", fetch);
    const box = page();
    await settle();

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`https://api.github.com/repos/${REPO}/releases/latest`);
    expect(options).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
    expect(box.hidden).toBe(false);
    expect(box.textContent).toContain("IRIOS Media 1.2.0 is available (installed: 1.0.0)");
    const link = box.querySelector("a");
    expect(link.href).toBe(`${RELEASES}/tag/v1.2.0`);
    expect(link.rel).toBe("noopener noreferrer");
  });

  it("shows nothing when the installed version is the latest, or newer, or the answer is not a version", async () => {
    for (const tag of ["v1.0.0", "0.9.9", "1.0.0-beta", "latest", null]) {
      store.clear();
      vi.stubGlobal("fetch", answer({ tag_name: tag, html_url: `${RELEASES}/tag/x` }));
      const box = page();
      await settle();
      expect(box.hidden, String(tag)).toBe(true);
    }
  });

  it("compares by numbers, not as text", async () => {
    vi.stubGlobal("fetch", answer({ tag_name: "1.10.0", html_url: `${RELEASES}/tag/1.10.0` }));
    const box = page({ version: "1.9.3" });
    await settle();
    expect(box.hidden).toBe(false);
  });

  it("links only to this repository's releases, whatever the answer says", async () => {
    vi.stubGlobal("fetch", answer({ tag_name: "2.0.0", html_url: "https://evil.example/download" }));
    const box = page();
    await settle();
    expect(box.querySelector("a").href).toBe(RELEASES);
  });

  it("asks GitHub at most once every 12 hours, also after a failure", async () => {
    const fetch = answer({ tag_name: "1.1.0", html_url: `${RELEASES}/tag/1.1.0` });
    vi.stubGlobal("fetch", fetch);
    page();
    await settle();
    const box = page();
    await settle();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(box.hidden).toBe(false);

    store.clear();
    const failing = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", failing);
    page();
    await settle();
    page();
    await settle();
    expect(failing).toHaveBeenCalledTimes(1);

    store.setItem(`irios-latest-release:${REPO}`, JSON.stringify({ tag: "1.1.0", at: Date.now() - 13 * 3600 * 1000 }));
    const again = answer({ tag_name: "1.1.0" });
    vi.stubGlobal("fetch", again);
    page();
    await settle();
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("asks nothing when turned off or when the box is not well formed", async () => {
    const fetch = answer({ tag_name: "9.0.0" });
    vi.stubGlobal("fetch", fetch);
    page({ check: "false" });
    page({ version: "dev" });
    page({ repository: "../../evil" });
    await settle();
    expect(fetch).not.toHaveBeenCalled();
  });
});
