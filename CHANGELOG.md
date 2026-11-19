# Changelog

## Unreleased

### Fixed (found on a SFRA 8 sandbox)

- The events of the page (search, category-view, product-view…) reach the storefront JS: B2C Commerce hands them to
  the footer hook as a Java list, not a JavaScript array.
- "sfra" consent mode: SFRA 7+ sends the shopper's answer to `ConsentTracking-SetConsent` (`SetSession` before).
- The IRIOS browser id is kept on the order, and the "external" consent mode works: cookies are read from the B2C
  Commerce request (SFRA's req object has none).
- Display placements and Sponsored Products in the search results wait until the shopper's consent is known: when
  the IRIOS loader came before it (it is cached), the auction went without identifiers even with consent.
- The "Category: …" positions are only placed on category pages and the "Product: …" ones on product pages, as in
  the other integrations: SFRA's search results use the same grid and sidebar, so they showed there too.
- Push notifications did not work: B2C Commerce rejects the `Service-Worker-Allowed` header (`Irios-ServiceWorker`
  answered a 500), and without it a service worker at `/on/demandware.store/…` cannot control the storefront. The
  service worker is now served with no headers at the URL of a pipeline alias (*URL Rules → Pipeline URLs*: alias
  `irios-sw` for `Irios-ServiceWorker`, at `/s/<SiteID>/irios-sw`, or `/irios-sw` with a hostname alias), and
  registered exactly as the IRIOS loader does, with its default scope. Without the alias push stays off on the
  storefront and the reason is logged. Static mappings do not work: they always redirect, and browsers refuse a
  redirected service worker.

### Added

- Version and updates: Merchant Tools → IRIOS Media shows the installed version, and a notice when GitHub has a newer
  release, asked by the browser at most every 12 hours with nothing about the store (*General → Updates*, on by
  default; new site preference `iriosCheckUpdates`). Releases are a zip with the cartridges, the metadata and
  `bin/upload.sh` (`bin/package.sh`).
- Sensitive categories (*General → Privacy*): the categories, with everything below them, whose products may reveal a
  shopper's health (GDPR art. 9, DSA art. 26.3), and optionally every search (*Treat all searches as sensitive*, off
  by default). Their pages send no events and request their ads without identifiers, as without consent; cart events
  leave their products out; and the orders feed leaves out every order with one of their products. Whatever cannot be
  checked counts as sensitive. New site preferences `iriosSensitiveCategories` and `iriosSensitiveSearch` (import the
  metadata again).

- `bm_irios`, a Business Manager cartridge with the menu *Merchant Tools → IRIOS Media*: every setting of the
  integration in four pages (General, Sponsored Products, Display, Push Notifications), with the Sponsored Products
  positions and the Display placements as tables (add and remove rows, dropdowns for format, device and position) and
  one field per theme selector, instead of typing JSON. It saves the same site preferences, validated with the
  storefront's own rules, and nothing while a value is invalid; enabling a block without what it needs (domain and
  store id, a position, a placement, the push ad unit) is not saved either. Business Manager cartridge path:
  `bm_irios:int_irios`; the *IRIOS Media* modules have to be given to the roles that manage them. The IRIOS Media
  preferences are no longer shown in Site Custom Preferences (no attribute groups), so they are edited in one place.

- The feed the sync service reads (`/custom/irios-feed/v1`, a Custom API of SCAPI): the orders and the customers of
  the site **with the identifiers already hashed here**, so no email, phone or name ever leaves Salesforce in clear.
  Its client only needs the scopes `sfcc.catalogs`, `sfcc.products` and `c_irios_feed`.
- Phone numbers written in national format are converted to E.164 for the countries the cartridge knows; one it
  cannot convert is not sent, instead of being hashed wrong.
- The shopper's answer to IRIOS Media is also kept on their profile (`Profile.custom.iriosConsent`) when they order,
  so the feed only gives the customers who said yes.
- Sponsored Products: auction in the browser on the search page, the winners inserted at their positions with the
  storefront's own product tile (`Irios-Cards`), the repeated organic result hidden, and the results waiting for the
  ads (anti-flicker, 1.5 s at most). One ad at the top of the search box suggestions (`SEARCH_BAR`).
- Display placements: automatic positions (sidebar, inside the listing, end of the listing, before the product
  description, before the related products), by hand with `Irios-Display` and in Page Designer with the **IRIOS
  Display** component. A single auction for the whole page.
- Push notifications: the invitation at the configured moment, the service worker served by the cartridge
  (`Irios-ServiceWorker`, at the storefront URL of its pipeline alias `irios-sw`) and the subscription cancelled when
  consent is withdrawn.
- «About this ad» (DSA, art. 26.1) on every ad, in the storefront's language (resource bundle `irios`, English by
  default).
- Theme selectors (site preference): a storefront whose theme does not render SFRA's markup adapts the cartridge
  without waiting for a version of it.
- Upload to a sandbox (`bin/upload.sh`) and end-to-end tests against its SFRA storefront (`e2e/run.sh`).

- Site preferences of the "IRIOS Media" group (metadata to import), validated by the cartridge: invalid values are
  left out and logged.
- Page type (`pageType`) of home, search, category, product, cart, checkout and order confirmation pages.
- Consent: SFRA tracking consent, an external consent platform (`window.IriosSfcc.setConsent()`) or always.
- IRIOS Media tracker loaded only with consent; `Irios-Context` endpoint (never cached) with consent and the uids of
  the logged-in shopper (customer number, email and phone hashes).
- Shopper events: page, category, search, product and variant views, cart changes, cart view and checkout.
- The IRIOS browser id is kept on each order placed with consent (`Order.custom.iriosUid`) for the sync service.
