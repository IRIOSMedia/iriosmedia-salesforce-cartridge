import { describe, expect, it } from "vitest";
import { settle, storefront } from "./harness.mjs";

const productView = { id: "product-view", products: [{ id: "v1", quantity: 1, price: 79.99 }] };

describe("storefront JS: events", () => {
  it("with consent: page-view and the page's events, with store, session, uids and consent", async () => {
    const page = storefront({
      config: { events: [productView] },
      context: { consent: true, uids: [{ namespace: "CRM", uid: "7" }] },
    });
    await settle();
    expect(page.sent.map((e) => e.id)).toEqual(["page-view", "product-view"]);
    expect(page.sent[1]).toMatchObject({
      ...productView,
      storeId: "42",
      uids: [{ namespace: "CRM", uid: "7" }],
      consent: { gdpr: true },
    });
    expect(page.sent[1].sessionId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("without consent no event is sent", async () => {
    const page = storefront({ config: { events: [productView] }, jquery: true });
    await settle();
    window.IriosSfcc.track({ id: "search", value: "x" });
    window.jQuery(document).trigger("ajaxSuccess", [{ responseJSON: { iriosEvents: [{ id: "add-to-cart" }] } }]);
    await settle();
    expect(page.sent).toEqual([]);
  });

  it("cart changes: the iriosEvents of the AJAX answers", async () => {
    const page = storefront({ config: {}, context: { consent: true, uids: [] }, jquery: true });
    await settle();
    const added = { id: "add-to-cart", products: [{ id: "v1", quantity: 2, price: 10 }] };
    window.jQuery(document).trigger("ajaxSuccess", [{ responseJSON: { iriosEvents: [added] } }]);
    await settle();
    expect(page.sent.map((e) => e.id)).toEqual(["page-view", "add-to-cart"]);
    expect(page.sent[1].products).toEqual(added.products);
  });

  it("choosing a variant sends its product-view once", async () => {
    const page = storefront({ config: { events: [productView] }, context: { consent: true, uids: [] }, jquery: true });
    await settle();
    const select = (id) =>
      window.jQuery(document.body).trigger("product:afterAttributeSelect", {
        data: { product: { id, productType: "variant", price: { sales: { value: 85 } } } },
      });
    select("v1"); // the one already reported
    select("v2");
    select("v2");
    await settle();
    expect(page.sent.map((e) => e.products && e.products[0].id)).toEqual([undefined, "v1", "v2"]);
    expect(page.sent[2].products[0]).toEqual({ id: "v2", quantity: 1, price: 85 });
  });

  it("the same event twice within 2 s is sent once", async () => {
    const page = storefront({ config: {}, context: { consent: true, uids: [] } });
    await settle();
    window.IriosSfcc.track({ id: "search", value: "stick" });
    window.IriosSfcc.track({ id: "search", value: "stick" });
    await settle();
    expect(page.sent.filter((e) => e.id === "search")).toHaveLength(1);
  });

  it("consent given while on the page: the page's events are sent then", async () => {
    let consent = false;
    const page = storefront({ config: { consentMode: "external", events: [productView] }, context: () => ({ consent, uids: [] }) });
    await settle();
    expect(page.sent).toEqual([]);
    consent = true;
    window.IriosSfcc.setConsent(true);
    await settle();
    expect(page.sent.map((e) => e.id)).toEqual(["page-view", "product-view"]);
  });

  // In a real store this file and SFRA's main.js are both deferred and this one runs first: jQuery comes later
  it("with SFRA's jQuery defined after this file: cart and variant events still arrive", async () => {
    const page = storefront({ config: { events: [productView] }, context: { consent: true, uids: [] }, jquery: "late" });
    await settle();
    const added = { id: "add-to-cart", products: [{ id: "v1", quantity: 2, price: 10 }] };
    window.jQuery(document).trigger("ajaxSuccess", [{ responseJSON: { iriosEvents: [added] } }]);
    window.jQuery(document.body).trigger("product:afterAttributeSelect", {
      data: { product: { id: "v2", productType: "variant", price: { sales: { value: 85 } } } },
    });
    await settle();
    expect(page.sent.map((e) => e.id)).toEqual(["page-view", "product-view", "add-to-cart", "product-view"]);
    expect(page.sent[3].products[0].id).toBe("v2");
  });

  it("SFRA tracking consent given in its dialog, with jQuery defined after this file: the page's events are sent then", async () => {
    let consent = false;
    const page = storefront({ config: { events: [productView] }, context: () => ({ consent, uids: [] }), jquery: "late" });
    await settle();
    expect(page.sent).toEqual([]);
    consent = true;
    window.jQuery(document).trigger("ajaxComplete", [{}, { url: "/ConsentTracking-SetConsent?consent=true" }]);
    await settle();
    expect(page.sent.map((e) => e.id)).toEqual(["page-view", "product-view"]);
  });
});
