# Changelog

## Unreleased

First release: IRIOS Media for Salesforce B2C Commerce storefronts built on SFRA, checked end to end on a sandbox with
SFRA 8.

### Storefront (`int_irios`)

- Page type (`pageType`) of home, search, category, product, cart, checkout and order confirmation pages.
- Consent: SFRA tracking consent (`ConsentTracking-SetConsent` in SFRA 7+, `SetSession` before), an external consent
  platform (`window.IriosSfcc.setConsent()`) or always. The IRIOS Media tracker loads only with consent, and the
  `Irios-Context` endpoint (never cached) gives the consent and the uids of the logged-in shopper (customer number,
  email and phone hashes). Ads wait until the shopper's consent is known, so they are requested with identifiers
  whenever there is consent.
- Shopper events: page, category, search, product and variant views, cart changes, cart view and checkout.
- Phone numbers written in national format are converted to E.164 for the countries the cartridge knows before being
  hashed; a number it cannot convert is not sent.
- Sponsored Products: auction in the browser on the search page, the winners inserted at their positions with the
  storefront's own product tile (`Irios-Cards`), the repeated organic result hidden, and the results waiting for the
  ads (anti-flicker, 1.5 s at most). One ad at the top of the search box suggestions (`SEARCH_BAR`).
- Display placements (image and video): automatic positions (sidebar, inside the listing, end of the listing, before
  the product description, before the related products), the "Category: …" ones on category pages and the
  "Product: …" ones on product pages; by hand with `Irios-Display` and in Page Designer with the **IRIOS Display**
  component. A single auction for the whole page.
- Push notifications: the invitation at the configured moment, the service worker served by the cartridge
  (`Irios-ServiceWorker`) at the storefront URL of its pipeline alias `irios-sw` and registered with the IRIOS loader's
  default scope, and the subscription cancelled when consent is withdrawn.
- «About this ad» (DSA, art. 26.1) on every ad, in the storefront's language (resource bundle `irios`, English by
  default).
- Sensitive categories: the categories, with everything below them, whose products may reveal a shopper's health
  (GDPR art. 9, DSA art. 26.3), and optionally every search (off by default). Their pages send no events and request
  their ads without identifiers, as without consent; cart events leave their products out; and the orders feed leaves
  out every order with one of their products. Whatever cannot be checked counts as sensitive.
- Theme selectors: a storefront whose theme does not render SFRA's markup adapts the cartridge from Business Manager.
- With consent, the IRIOS browser id is kept on each order (`Order.custom.iriosUid`) and the shopper's answer on their
  profile (`Profile.custom.iriosConsent`), so purchases can be attributed and only the customers who said yes are
  shared.

### Sync service feed

- `/custom/irios-feed/v1`, a Custom API of SCAPI: the orders and the customers of the site **with the identifiers
  already hashed in the cartridge**, so no email, phone or name ever leaves Salesforce in clear. Its API client only
  needs the scopes `sfcc.catalogs`, `sfcc.products` and `c_irios_feed`.

### Business Manager (`bm_irios`)

- Merchant Tools → IRIOS Media: every setting of the integration in four pages (General, Sponsored Products, Display,
  Push Notifications), with the Sponsored Products positions and the Display placements as tables (add and remove
  rows, dropdowns for format, device and position) and one field per theme selector, with no JSON to type. Values are
  validated with the storefront's own rules and nothing is saved while one is invalid; enabling a block without what it
  needs (domain and store id, a position, a placement, the push ad unit) is not saved either.
- The installed version under every page title, and a notice when GitHub has a newer release, asked by the browser at
  most every 12 hours with nothing about the store (*General → Updates*, on by default).

### Tooling

- Site metadata to import (`metadata/site_import`): the site preferences and the order and profile attributes.
- `bin/upload.sh`: upload of the cartridges and the metadata to an instance (WebDAV).
- End-to-end tests against an SFRA storefront (`e2e/run.sh`).
- Release zip with the cartridges, the metadata and `bin/upload.sh` (`bin/package.sh`), published by GitHub Actions
  for every version tag.
