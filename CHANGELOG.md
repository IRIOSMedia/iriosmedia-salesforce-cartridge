# Changelog

## 1.0.0 - 2026-12-18

First release: IRIOS Media for Salesforce B2C Commerce storefronts built on SFRA, checked end to end on a sandbox with
SFRA 8.

### Storefront (`int_irios`)

- Page type (`pageType`) of home, search, category, product, cart, checkout and order confirmation pages, and
  `MERCHANDISING` for the listings set up by a promotion (`pmid`), a price range or refinements such as a brand.
- Consent: SFRA tracking consent (`ConsentTracking-SetConsent` in SFRA 7+, `SetSession` before), an external consent
  platform (`window.IriosSfcc.setConsent()`), Google Consent Mode v2 set by the store's cookie banner (read from
  `dataLayer`: `ad_storage` granted, and neither `ad_user_data` nor `ad_personalization` denied) or always. With Google
  Consent Mode v2, a page stores the shopper's answer only when the banner gives a new one, and follows the answer
  another tab of the same browser stored, so two open tabs with different answers never undo each other (giving and
  withdrawing consent again and again, and asking IRIOS Media to erase the shopper each time). The IRIOS Media tracker loads only with consent, and the
  `Irios-Context` endpoint (never cached) gives the consent and the uids of the logged-in shopper (customer number,
  email and phone hashes). Ads wait until the shopper's consent is known, so they are requested with identifiers
  whenever there is consent.
- Shopper events: page, category, search, product and variant views, cart changes, cart view and checkout.
- Phone numbers written in national format are converted to E.164 for the countries the cartridge knows before being
  hashed; a number it cannot convert is not sent.
- Sponsored Products: auction in the browser on the search page, the winners inserted at their positions with the
  storefront's own product tile (`Irios-Cards`), the repeated organic result hidden, and the results waiting for the
  ads (anti-flicker, 1.5 s at most, also when the storefront JS does not load). One ad at the top of the search box
  suggestions (`SEARCH_BAR`), with the suggestions panel hidden while it arrives (600 ms at most). A search with a
  single result shows its results page with its ads, as SFRA does.
- Display placements (image and video): automatic positions from the catalog shared by every IRIOS Media integration
  (top of the listing, inside it, end of it and the sidebar, before the product description, before the related
  products), the "Category: …" ones on category pages and the "Product: …" ones on product pages; by hand with
  `Irios-Display` and in Page Designer with the **IRIOS Display** component. The home page is always placed by hand
  (every home page is different), usually `home-main` and `home-secondary` with one placement per device; a
  placement saved with a home position of an earlier build is read as *Manual only*. A single auction for the whole
  page. A creative wider than the room the page leaves (a 728×90 banner in a narrow column) is scaled down to fit,
  never up.
- Every ad request (banners, videos and Sponsored Products) carries the storefront language, as IRIOS Media
  requires: the request locale as language and region (`es-ES`), the site's default locale when the request is in
  `default`, the language alone (`es`) if the region is not usable, and no ads (instead of an error) if there is no
  usable language at all.
- Push notifications: the invitation at the configured moment, not again for the configured days if the shopper said
  no ("NO" in the invitation, or the browser's prompt closed without allowing) and again on the next visit if they left
  without answering, the service worker served by the cartridge
  (`Irios-ServiceWorker`) at the storefront URL of its pipeline alias `irios-sw` and registered with the IRIOS loader's
  default scope, and the subscription cancelled when consent is withdrawn. Never on a sensitive page, because the
  subscription carries the shopper's identifiers.
- «About this ad» (DSA, art. 26.1) on every ad, in the storefront's language (resource bundle `irios`, English by
  default).
- Sensitive categories: the categories, with everything below them, whose products may reveal a shopper's health
  (GDPR art. 9, DSA art. 26.3), and optionally every search (off by default). Their pages send no events and request
  their ads without identifiers, as without consent; cart events leave their products out; and the orders feed leaves
  out every order with one of their products. Whatever cannot be checked counts as sensitive.
- Theme selectors: a storefront whose theme does not render SFRA's markup adapts the cartridge from Business Manager.
- With consent, the IRIOS browser id is kept on each order (`Order.custom.iriosUid`), so purchases can be attributed.
- The customer's latest answer on their profile (`Profile.custom.iriosConsent`): yes when their consent is granted
  while logged in, no when they withdraw it, and their answer at each order. Only the customers whose latest answer
  is yes are shared. A customer whose latest answer is yes and who then buys without consent, for example from
  another browser where they never accepted the cookies, withdraws it: the cartridge records a withdrawal of that
  customer, so IRIOS Media erases them.
- Consent withdrawal and erasure: when the shopper withdraws consent, the storefront JS posts to `Irios-Revoke` before
  it clears the IRIOS cookies, and the cartridge records the withdrawal of the browser (its IRIOS id, read from its own
  cookie) and of the logged-in customer (hashed identifiers) as `IriosRevocation` custom objects, once per withdrawal,
  also when another open tab sends it again after the first one removed the IRIOS cookie.
  The sync service reads them and IRIOS Media erases those shoppers.
- The same email rule everywhere: an email is hashed only when it has an "@", in the browser uids as in the feed.
- Ads show sooner: every page opens the connection to the IRIOS script domain in the `<head>` (preconnect) and asks
  `Irios-Context` for the visitor's consent and uids from there, as soon as the page starts loading, instead of when
  the storefront JS runs at the end of the page; the JS uses that answer. On a page with ads (an automatic position of
  its type or a slot placed by hand, for this device, or a search with Sponsored Products) `irios-loader.js` is
  fetched while the consent is being read instead of after it. The auctions still wait for the consent.

### Sync service feed

- **Stock notices.** When an order is placed, the cartridge tells the sync service which products it took stock from
  (`POST https://<IRIOS Media domain>/v1/webhooks/salesforce/<Store ID>`), so a product that runs out stops being
  advertised within seconds. Nothing to configure: the notice is signed with a secret the cartridge generates (custom
  object `IriosSyncSecret`; the storefront cannot write site preferences), which the sync service reads with
  `GET …/sync` of the feed. A 2-second timeout, and a failure never stops the order.

- `/custom/irios-feed/v1`, a Custom API of SCAPI: the orders and the customers of the site **with the identifiers
  already hashed in the cartridge**, so no email, phone or name ever leaves Salesforce in clear. Its API client only
  needs the scopes `sfcc.catalogs`, `sfcc.products` and `c_irios_feed`.
- Identifiers and address traits only with consent: an order placed without it carries the purchase alone.
- Exact purchase amounts without taxes on every order (`subtotalNet`, `discountNet`, `shippingNet`, `taxTotal`) and on
  every line (`taxRate`, line amounts with and without taxes, before and after product discounts, and the same per
  unit), taken from B2C Commerce's own line-by-line tax calculation, so they are exact on sites with tax-included
  prices and orders that mix tax rates.
- The payment and shipping methods of every order (`paymentMethod`, `shippingMethod`), by the names the shopper saw
  at the checkout.
- `revocations`: the consent withdrawals, with the same `uids` as an order and the same paging as the customers, so
  IRIOS Media erases those shoppers.

### Business Manager (`bm_irios`)

- Merchant Tools → IRIOS Media: every setting of the integration in four pages (General, Sponsored Products, Display,
  Push Notifications), with the Sponsored Products positions and the Display placements as tables (add and remove
  rows, dropdowns for format, device and position) and one field per theme selector, with no JSON to type. Each
  Display position shows the name of its ad unit in IRIOS Media (`plp-top`, `pdp-main`…, with `-mobile` for the
  mobile one) and, with the Tag empty, fills the Tag with it. Values are
  validated with the storefront's own rules and nothing is saved while one is invalid; enabling a block without what it
  needs (domain and store id, a position, a placement, the push ad unit) is not saved either.
- Sensitive categories are chosen in a checkbox list of the site catalog (online and offline categories, in catalog
  order), the same control as in the other IRIOS Media integrations. It stays folded to a one-line summary until you
  open it; each branch opens on its own, the branches with a marked category start open, and a filter finds a category
  by name or ID in large catalogs. Checking a category shows everything below it as included. Marked categories that
  are no longer in the catalog are listed, and removed the next time the page is saved.
- The installed version under every page title, and a notice when GitHub has a newer release, asked by the browser at
  most every 12 hours with nothing about the store (*General → Updates*, on by default).

### Tooling

- Site metadata to import (`metadata/site_import`): the site preferences, the order and profile attributes and the
  custom object type `IriosRevocation`.
- `bin/upload.sh`: upload of the cartridges and the metadata to an instance (WebDAV).
- End-to-end tests against an SFRA storefront (`e2e/run.sh`).
- Release zip with the cartridges, the metadata and `bin/upload.sh` (`bin/package.sh`), published by GitHub Actions
  for every version tag.
