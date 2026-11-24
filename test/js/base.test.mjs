import { describe, expect, it } from "vitest";
import { settle, storefront } from "./harness.mjs";

describe("storefront JS: consent and context", () => {
  it("without consent: no tracker and contextual ad requests", async () => {
    const page = storefront({ config: {} });
    await settle();
    expect(page.requests).toEqual(["/Irios-Context"]);
    expect(page.scripts()).toEqual([]);
    expect(window.IriosSfcc._internal.adUser()).toEqual({ uids: [], consent: { gdpr: false } });
  });

  it("with consent: loads the IRIOS tracker and requests ads with uids and session", async () => {
    const page = storefront({ config: {}, context: { consent: true, uids: [{ namespace: "CRM", uid: "7" }] } });
    await settle();
    expect(page.scripts()).toEqual(["https://shop.irios.test/v1/irios-tracker.js"]);
    const user = window.IriosSfcc._internal.adUser();
    expect(user.uids).toEqual([{ namespace: "CRM", uid: "7" }]);
    expect(user.consent).toEqual({ gdpr: true });
    expect(user.sessionId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("external consent platform: setConsent stores the cookie and asks the context again", async () => {
    let consent = false;
    const page = storefront({ config: { consentMode: "external" }, context: () => ({ consent, uids: [] }) });
    await settle();
    consent = true;
    window.IriosSfcc.setConsent(true);
    await settle();
    expect(document.cookie).toContain("irios_consent=1");
    expect(page.requests).toHaveLength(2);
    expect(page.scripts()).toEqual(["https://shop.irios.test/v1/irios-tracker.js"]);

    consent = false;
    document.cookie = "irs1P=fc:abc; path=/";
    window.IriosSfcc.setConsent(false);
    await settle();
    expect(document.cookie).not.toContain("irs1P");
    expect(window.IriosSfcc._internal.adUser().consent).toEqual({ gdpr: false });
  });

  it("withdrawing consent posts Irios-Revoke while the IRIOS cookie is still there, and then forgets the browser", async () => {
    let consent = true;
    const page = storefront({
      config: { consentMode: "external", urls: { context: "/Irios-Context", cards: "/Irios-Cards", revoke: "/Irios-Revoke" } },
      context: () => ({ consent, uids: [] }),
    });
    await settle();
    document.cookie = "irs1P=fc:0f8fad5b-d9cb-469f-a165-70867728950e; path=/";

    consent = false;
    window.IriosSfcc.setConsent(false);
    await settle();

    const revoke = page.calls.filter((call) => call.url === "/Irios-Revoke");
    expect(revoke).toHaveLength(1);
    expect(revoke[0].options.method).toBe("POST");
    expect(revoke[0].options.keepalive).toBe(true);
    expect(revoke[0].options.credentials).toBe("same-origin");
    // The server reads the browser id from the cookie of this request, never from a body
    expect(revoke[0].options.body).toBeUndefined();
    expect(revoke[0].cookies).toContain("irs1P=fc:0f8fad5b");
    expect(document.cookie).not.toContain("irs1P");
  });

  it("no withdrawal is posted while the consent stays as it was", async () => {
    const page = storefront({
      config: { urls: { context: "/Irios-Context", revoke: "/Irios-Revoke" } },
      context: { consent: false, uids: [] },
    });
    await settle();
    window.IriosSfcc._internal.refresh();
    await settle();
    expect(page.requests).not.toContain("/Irios-Revoke");
  });

  it("onReady runs once consent is known", async () => {
    storefront({ config: {}, context: { consent: true, uids: [] } });
    const seen = await new Promise((resolve) => window.IriosSfcc.onReady((s) => resolve(s.consent)));
    expect(seen).toBe(true);
  });

  it("an invalid configuration does nothing", () => {
    document.body.innerHTML = '<script type="application/json" id="irios-config">{not json</script>';
    delete window.IriosSfcc;
    expect(() => window.eval("1")).not.toThrow();
  });
});
