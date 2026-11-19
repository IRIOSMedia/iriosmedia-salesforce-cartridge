# IRIOS Media for Salesforce B2C Commerce (SFRA)

Cartridges that connect a Salesforce B2C Commerce storefront built on SFRA with IRIOS Media,
the retail media network: shopper events, Sponsored Products, display ads (image and video) and push notifications.

| Cartridge | What it does | Cartridge path |
|---|---|---|
| `int_irios` | The storefront: tracker, events, ads, push, consent, the IRIOS browser id on the order and the feed of orders and customers for the sync service | The site's: `int_irios:app_storefront_base` |
| `bm_irios` | The Business Manager menu *IRIOS Media*: every setting of the integration, with the Sponsored Products positions and the Display placements as tables | Business Manager's: `bm_irios:int_irios` |

> Settings in Business Manager, the page type of every page, consent, the shopper events, Sponsored Products (results
> and search box), Display placements, push notifications, sensitive categories and «About this ad». Checked end to
> end on a B2C Commerce sandbox with SFRA 8.

The catalog is read by the IRIOS Media sync service with the store's API client (the Admin APIs of SCAPI), and it is
the only one that sends anything to IRIOS Media. **The orders and the customers it reads from this cartridge**
(`/custom/irios-feed/v1`, a Custom API of SCAPI), with the identifiers already hashed here: the service never
receives an email, a phone or a name in clear. The cartridge also keeps, with consent, the IRIOS browser id on each
order (`Order.custom.iriosUid`) so the purchase can be attributed.

## Setup checklist

Do it in this order on each instance (sandbox, staging, production). Each step links to its details.

**What IRIOS Media gives you:** the IRIOS Media domain, the Store ID, and an ad unit ID and auth for each Sponsored
Products position, each Display placement and push notifications.

1. **Upload the cartridges** `int_irios` and `bm_irios` to the code version that has SFRA (usually the active one):
   [Upload](#1-upload).
2. **Activate that code version** if it is not the active one: Administration → Site Development → Code Deployment.
3. **Import the metadata** (`metadata/site_import`) in Administration → Site Development → Site Import & Export:
   [Metadata](#2-metadata). Again after every version whose CHANGELOG says so.
4. **Storefront cartridge path** of each site: `int_irios` before SFRA, e.g. `int_irios:app_storefront_base`:
   [Cartridge paths](#3-cartridge-paths-and-permissions).
5. **Business Manager cartridge path**: `bm_irios:int_irios`.
6. **Permissions**: give the *IRIOS Media* modules to the Business Manager roles that will manage them.
7. **Settings**: Merchant Tools → IRIOS Media → *General* (enable, domain, Store ID, consent, sensitive categories),
   then *Sponsored Products*, *Display (Image and Video)* and *Push Notifications*: [Settings](#4-settings).
8. **Consent**: if the mode is *SFRA tracking consent*, make sure SFRA's tracking consent dialog is shown on the site;
   with a consent platform, make it call `window.IriosSfcc.setConsent()`: [Consent](#5-consent).
9. **Page Designer** (optional): the *IRIOS Display* component for placements without an automatic position:
   [Page Designer](#6-page-designer).
10. **Push notifications** (if used): pipeline alias `irios-sw` for `Irios-ServiceWorker`, and send IRIOS Media the
    exact path of the service worker: [Push notifications](#7-push-notifications).
11. **Sync service access**: create an Account Manager API client for IRIOS Media and send IRIOS Media what it needs:
    [Sync service access](#8-sync-service-access-the-feed).
12. **Check it** in a browser: [Verification and troubleshooting](#verification-and-troubleshooting).

Without the integration enabled, or without domain and Store ID, the storefront stays exactly as without the
cartridge.

## 1. Upload

**Get the cartridges**: the zip of the latest release, *Assets* of
[Releases](https://github.com/IRIOSMedia/iriosmedia-salesforce-cartridge/releases)
(`iriosmedia-salesforce-cartridge-<version>.zip`: the cartridges, the metadata, `bin/upload.sh` and this README), or
a clone of this repository at the tag of a release (`git checkout <version>`), never an untagged commit.

**With `bin/upload.sh`** (bash, `curl`, `zip`, `python3`). Copy `dw.json.example` to `dw.json` (git-ignored) and fill
it in:

| Key | Value |
|---|---|
| `hostname` | The instance host, e.g. `xxxx-001.dx.commercecloud.salesforce.com` (no `https://`) |
| `username` | A Business Manager login (email) |
| `password` | An **access key** of that user, not their password: Business Manager → *My Profile* (bottom left) → *Access Keys: Manage Access Keys* → generate one with scope **WebDAV File Access and UX Studio** |
| `code-version` | The code version that has the storefront's SFRA cartridges, usually the active one (Administration → Site Development → Code Deployment). A code version is the whole set of cartridges: uploading to a new, empty one and activating it would leave the site without SFRA |

```bash
bin/upload.sh            # int_irios and bm_irios → Cartridges/<code-version>/ (replaces them)
bin/upload.sh metadata   # the same, plus metadata/site_import → Impex/src/instance/irios-metadata.zip
```

It does not activate the code version nor change any cartridge path. Uploading to the active version takes effect at
once on the sites whose cartridge path has the cartridges.

**With your own deploy** (`sfcc-ci`, `b2c-tools`, Prophet / the VS Code uploader, a CI pipeline): deploy
`cartridges/int_irios` and `cartridges/bm_irios` with the rest of your cartridges, in the same code version. For the
metadata, zip a folder that contains `meta/` (the content of `metadata/site_import`) and upload it in Site Import &
Export, or import it with your tool's site import.

## 2. Metadata

Administration → Site Development → **Site Import & Export** → *Import*: select `irios-metadata.zip` (uploaded by
`bin/upload.sh metadata`, or with *Upload* on that page) and import it. It is instance-wide (system object
extensions) and adds:

- the site preferences of the IRIOS Media settings (`irios…`), edited only in Merchant Tools → IRIOS Media;
- `Order.custom.iriosUid` (the IRIOS browser id when the order was placed, only with consent) and
  `Order.custom.iriosConsent` (whether the shopper had consented), in the attribute group *IRIOS Media* of the order;
- `Profile.custom.iriosConsent` (the shopper's answer when they last ordered), which the feed uses to give only the
  customers who said yes.

Import it again after every version that changes `metadata/` (the CHANGELOG says so). It only adds and updates
attributes: the stored settings are kept.

## 3. Cartridge paths and permissions

- **Storefront**: Administration → Sites → Manage Sites → the site → *Settings* → Cartridges. Put `int_irios` before
  SFRA's cartridge: `int_irios:app_storefront_base`, or with other cartridges e.g.
  `app_custom_x:int_irios:plugin_y:app_storefront_base`. It extends SFRA's controllers with `server.append` /
  `server.prepend` (Home, Search, Product, Cart, Checkout, CheckoutServices, Order), so cartridges to its left keep
  working as long as they extend those controllers (`module.superModule`) instead of replacing them. The cartridge
  also has to be in the site's path for the [feed](#8-sync-service-access-the-feed) to exist.
- **Business Manager**: Administration → Sites → Manage Sites → *Business Manager - Manage* → *Settings* →
  Cartridges: `bm_irios:int_irios` (added to whatever is there). `bm_irios` validates with the storefront's own
  rules, which are in `int_irios`.
- **Permissions**: Administration → Organization → Roles & Permissions → the role → *Business Manager Modules* →
  select the site (or all of them) → tick the *IRIOS Media* modules (General, Sponsored Products, Display (Image and
  Video), Push Notifications). Administrators need it too: the menu Merchant Tools → IRIOS Media does not appear
  until the role has them. Log out and in if the menu does not show.

## 4. Settings

Merchant Tools → **IRIOS Media**, with the site selected (each site has its own), one page per group with the names
shared by every IRIOS Media integration (always in English). Each page validates with the storefront's rules and
saves nothing while a value is invalid.

**General**

| Setting | |
|---|---|
| Enable IRIOS Media | Main switch. It cannot be saved on without the domain and the Store ID |
| IRIOS Media domain | Domain of the IRIOS Media scripts, without `https://` or path. Given by IRIOS Media |
| Store ID | Numeric ID of the store in IRIOS Media. Given by IRIOS Media |
| Consent | `sfra` (default): SFRA tracking consent. `external`: a consent platform (OneTrust, Cookiebot…) calls `window.IriosSfcc.setConsent(true \| false)` when the shopper decides. `always`: consent handled elsewhere. See [Consent](#5-consent) |
| *Privacy:* Sensitive categories | IDs of the site catalog categories whose products may reveal a shopper's health, one per line; each is shown with its path in the catalog, and one the catalog does not have is not saved. See [Sensitive categories](#sensitive-categories) |
| *Privacy:* Treat all searches as sensitive | Off by default. Search terms are free text: with it on, searches are sensitive too |
| *Updates:* Tell me about new versions | On by default. A notice on these pages when GitHub has a newer release: [Version and updates](#version-and-updates) |

**Sponsored Products**: Enable Sponsored Products; Sponsored label (empty: "Sponsored" in the storefront language);
Single-result search (shows the results page, and its ads, instead of SFRA's redirect to the product when a search
has one result); and the *Search results positions* as a table: position 1–50 in the results grid, ad unit ID and
auth, one row per Sponsored Products ad unit given by IRIOS Media. Enabling it needs at least one position.

**Display (Image and Video)**: Enable Display; and the *Placements* as a table:

| Column | |
|---|---|
| Tag | Your name for the placement: lowercase letters, numbers, `-` and `_`, unique. It is what templates and Page Designer refer to |
| Format | Image or Video, as the ad unit in IRIOS Media |
| Device | All, Desktop or Mobile |
| Ad unit ID, auth | Of the Display ad unit, given by IRIOS Media |
| Position | Manual only, Category: sidebar, Category: top, Category: in grid, Category: bottom, Product: description or Product: related. *Category: sidebar* is desktop only (on phones the sidebar is the filter panel, hidden until opened). *Manual only*: placed with a template include or Page Designer, see [Display](#display) |

After the table, *Grid: after product* (6 by default): for *Category: in grid*, the placement goes after this
product of the listing. Enabling Display needs at least one placement. The page also has *Theme selectors*, only for a
storefront whose theme does not render SFRA's markup: see [Stores with their own theme](#stores-with-their-own-theme).

**Push Notifications**: Enable Push Notifications; Ad unit ID and Ad unit auth (of the push ad unit, given by IRIOS
Media; required to enable it); When to ask for permission (After a purchase, the default, or After a number of
pages); Number of pages (2 by default); Ask again after (days) (30 by default; 0: on every visit). Push also needs the
service worker alias: see [Push notifications](#7-push-notifications).

The pages store the settings as site preferences (`irios…`, see `metadata/`), which the storefront reads. They are not
shown in Site Custom Preferences, so they are edited in one place only; the positions, the placements and the theme
selectors are JSON in them. Should a stored value still be invalid (e.g. imported), the storefront leaves it out and
logs it (log category `irios`), and the page shows a warning.

Changes apply to new page renders at once, but pages already in the page cache keep the old configuration until they
expire: see [Caching](#caching).

## 5. Consent

Without consent there is no tracker and nothing identifies the shopper; ads, if any, are contextual. The server
reads consent from:

- **`sfra`** (default): SFRA's own tracking consent dialog. When the shopper answers it, SFRA posts the answer to
  `ConsentTracking-SetConsent` (`SetSession` before SFRA 7) and keeps it in the session; the cartridge reads it there,
  and the tracker starts on the same page after "Yes". The dialog must therefore be shown on the site. It is SFRA's: its text is the
  content asset **`tracking_hint`** (Merchant Tools → Content → Content Assets), which must exist and be online in the
  site's library. Keep *Tracking (Default for New Storefront Session)* on **Disabled** (Merchant Tools → Site
  Preferences → Privacy), so nothing is tracked before the shopper answers. If the site never shows the dialog,
  nobody consents and nothing is tracked.
- **`external`**: a consent platform (OneTrust, Cookiebot, your own banner) calls
  `window.IriosSfcc.setConsent(true)` or `window.IriosSfcc.setConsent(false)` when the shopper decides, and whenever
  they change their mind. It stores the `irios_consent` cookie (`1` yes, `0` no, kept for a year), which the server
  reads. Withdrawing consent also cancels the push subscription.
- **`always`**: every visitor counts as consenting. Only when consent is collected and enforced elsewhere (e.g. the
  page is not served without it).

## 6. Page Designer

The cartridge adds one component, **IRIOS Display** (group *irios*), an empty slot that the storefront JS fills with
the ad of a Display placement:

- *Tag*: the tag of a placement of Merchant Tools → IRIOS Media → Display (usually one with position *Manual only*).
  An unknown tag renders nothing.
- *Page type*: only on pages the cartridge does not classify: `HOMEPAGE` for a home page built in Page Designer,
  `MERCHANDISING` for a landing, a brand page or a selection. Leave it empty on category, product and search pages.

It is plain markup with no layout of its own, so it works the same with SFRA's Bootstrap 4 or SFRA 8's Bootstrap 5
layouts. The component is available once `int_irios` is in the site's cartridge path; it is the only one the
cartridge has.

## 7. Push notifications

With consent, the shopper is invited to subscribe at the moment the settings say: after a purchase (the order
confirmation page) or after a number of pages of the visit. At most once per visit and, if they did not answer, not
again until the configured days have passed. The subscription itself is done by the IRIOS Media loader; withdrawing
consent cancels it.

### The service worker

The browser registers the service worker with its default scope, the directory of its URL, and it only works on the
pages inside that directory. The cartridge serves it at `Irios-ServiceWorker`, but its pipeline URL
(`/on/demandware.store/…`) covers no storefront page, and B2C Commerce does not allow the `Service-Worker-Allowed`
header that would widen the scope. So the route is given a **pipeline alias**:

1. Business Manager → *Merchant Tools → SEO → URL Rules → Pipeline URLs* (pipeline aliases), with the site selected:
   alias `irios-sw` for the pipeline `Irios-ServiceWorker`. An alias cannot contain a dot, so it cannot be `sw.js`.
2. The service worker is then at `/s/<SiteID>/irios-sw` on a storefront under `/s/<SiteID>/` (a sandbox:
   `/s/RefArch/irios-sw`), or at `/irios-sw` with a hostname alias: served there with no redirect, and its directory
   covers the storefront.
3. **Send IRIOS Media that path, with its leading `/`**, to set it as the service worker of your store in IRIOS Media.
   A relative name (`sw.js`, `irios-sw`) is resolved against each page and breaks. The storefront prints it in its
   configuration (`push.serviceWorker` in the `#irios-config` script of the page source).

To check it: open `https://<your storefront>/s/<SiteID>/irios-sw` (or `/irios-sw`): it must answer JavaScript
directly, with no redirect (a 404 means push is not enabled or the integration is not configured).

Use the pipeline alias, not a static mapping: B2C Commerce serves static mappings through a redirect, and browsers
only register a service worker served directly. Without the alias, push
notifications stay off on the storefront (no `push.serviceWorker` in the configuration) and the `irios` log says why.

## 8. Sync service access (the feed)

The IRIOS Media sync service reads the catalog with the Admin APIs of SCAPI and the orders and customers with the
cartridge's feed. It needs an API client of yours, read-only.

**In Account Manager** (an Account Manager admin of your organization) → API Client → *Add API Client*:

- a display name (e.g. "IRIOS Media sync") and a password: that is the **client secret**;
- *Roles*: **Salesforce Commerce API**, with the instance in its tenant filter (`<realm>_<instance>`, e.g.
  `abcd_prd`);
- *Allowed Scopes*: `sfcc.catalogs sfcc.products c_irios_feed` (the read-only ones are enough; the `.rw` variants
  also work). It does **not** need `sfcc.orders` or `sfcc.customerlists`;
- *Default Scopes*: the same;
- *Token Endpoint Auth Method*: `client_secret_basic`;
- save, and note the **API client ID**.

**The feed must be registered**: it is a Custom API of SCAPI that ships in `int_irios`
(`rest-apis/irios-feed`). B2C Commerce registers it when the code version that contains it is **active** and
`int_irios` is in the site's cartridge path. Registration errors appear in the Log Center under `CustomApiRegistry`.
Without the scope `c_irios_feed` (or without the feed registered) only the catalog is synced: no orders and no
customers.

**What IRIOS Media needs from you**:

| | Where to find it |
|---|---|
| API client ID | Account Manager |
| Client secret | The one you set. **Send it by a secure channel**, never in a plain email or chat |
| Short code | Administration → Site Development → Salesforce Commerce API Settings |
| Organization ID | Same page: `f_ecom_<realm>_<instance>` |
| Site ID | Administration → Sites → Manage Sites (e.g. `RefArch`); one IRIOS Media store per site |
| Catalog ID | The site catalog: Merchant Tools → Products and Catalogs → Catalogs |
| Product URL pattern | The public URL of a product with its ID as `{id}`, e.g. `https://www.example.com/{id}.html` (SCAPI does not give the SEO URL) |
| Catalog language and brand attribute | Only if the product texts are not in the default locale, or the brand is not in the standard `brand` attribute |
| Service worker path | Only for push: see [above](#7-push-notifications) |

### What the feed serves

The orders and the customers of the site are served by the cartridge as a **Custom API of SCAPI**, not by the
storefront: a storefront session cannot read somebody else's order, and this must not be reachable from the
storefront at all.

```
GET /custom/irios-feed/v1/organizations/{organizationId}/orders?siteId=…&c_updatedSince=…&c_cursor=…&c_limit=…
GET /custom/irios-feed/v1/organizations/{organizationId}/customers?siteId=…&c_updatedSince=…
```

**Nothing personal leaves in clear.** The cartridge hashes the identifiers before answering: SHA-256 of the trimmed,
lowercased email and of the phone in E.164, the same as the IRIOS Media plugin for WooCommerce and the module for
Magento. Of the address only the country, the region and the postcode travel, which are IRIOS Media traits. A phone
the cartridge cannot turn into E.164 is not sent at all: a wrong number, once hashed, would be somebody else's
identifier. National numbers are converted for the countries listed in `scripts/irios/identity.js`; anywhere else
the shopper's phone must be written in international format (+34…).

Orders are the confirmed and paid ones, without the ones with a product of a [sensitive
category](#sensitive-categories) (a page may then have fewer than `c_limit`; keep following `nextCursor` until it is
null). Customers are the registered shoppers who said yes to IRIOS Media when they
last ordered (`Profile.custom.iriosConsent`, kept at checkout). Orders keep the IRIOS browser id
(`Order.custom.iriosUid`) and the consent (`Order.custom.iriosConsent`) from the moment they were placed.

## Events

With consent, the storefront sends IRIOS Media:

| Event | When |
|---|---|
| `page-view` | Every page |
| `category-view` | Category listing, with the category path |
| `search` | Search results, with the search |
| `product-view` | Product page (a master product counts as its default variant, or the first in stock) and each variant chosen |
| `add-to-cart`, `remove-from-cart` | Adding, removing or changing the quantity of a cart line (the difference) |
| `cart-view` | Cart page, with its lines |
| `checkout-step` | Checkout |

Logged-in shoppers are identified with their customer number (`CRM`) and the SHA-256 of their email and of their
phone when it is in international format (`+34…`). Custom events: `window.IriosSfcc.track({id, value})`.

## Sensitive categories

What a shopper looks at or buys may reveal their health, a special category of personal data (GDPR art. 9), and ads
may not be based on profiles built with it (DSA art. 26.3). The merchant marks those categories in *General →
Privacy*: one category ID of the site catalog per line (Merchant Tools → Products and Catalogs → Catalogs → the site
catalog). None is marked and *Treat all searches as sensitive* is off by default. A marked category covers every
category below it, including the ones created later. A product is sensitive
when any of its categories in the site catalog (its category assignments and its primary category; for a variant,
its master's too) is sensitive. With *Treat all searches as sensitive*, search results and the search box are
sensitive too. Then:

- **Events**: a sensitive page (a sensitive category listing, a search inside one, the page of a sensitive product or
  of a master with a sensitive variant, and searches when so configured) sends no `page-view`, `category-view`,
  `search` or `product-view`, nor the variants chosen on it nor custom events (`window.IriosSfcc.track`); the IRIOS
  tracker is not even loaded for it. Events with products (`cart-view`, `add-to-cart`, `remove-from-cart`) keep only
  the products that are not sensitive and are not sent when none is left. Checkout steps carry no products and are
  sent. The server decides it, so cached pages carry only whether the page is sensitive (catalog data), never
  anything of the visitor.
- **Ads** on a sensitive page (and in the search box when searches are sensitive) are still shown, but requested and
  tracked without identifiers, exactly as without consent: no uids, no session, `consent.gdpr` false.
- **Purchases**: the [feed](#what-the-feed-serves) leaves out the orders with a sensitive product, so the
  purchase never reaches IRIOS Media. Customers and the catalog are not affected.

What cannot be checked (an error, a product no longer in the catalog) counts as sensitive. Marking a category later
does not take back what was already sent. Custom events sent with `window.IriosSfcc.track` on other pages are the
storefront's responsibility.

## Page type

Every ad request tells IRIOS Media the type of page it is shown on (`pageType`):

| Page | `pageType` |
|---|---|
| Home (Home-Show) | `HOMEPAGE` |
| Search results (Search-Show with `q`, also inside a category) | `SEARCH`, with the search |
| Category listing (Search-Show with `cgid`) | `CATEGORY`, with the category path |
| Product (Product-Show) | `PRODUCT_DETAIL`, with its primary category (or the deepest one) |
| Cart and checkout | `CHECKOUT` |
| Order confirmation | `CONFIRMATION` |

Other pages (Page Designer, content) get the type their Display placement sets. A page without a type, or without the category
or search its type requires, requests no ads. In IRIOS Media, the store must have those page types associated.

## Sponsored Products

With at least one position configured, on a search page the cartridge asks IRIOS Media for an auction in the browser
and puts the winning products in the results at their positions. Each ad is **the storefront's own product tile**:
the cartridge asks SFRA for it (`Irios-Cards`, which renders `Tile-Show`), so an ad looks exactly like a result. If
the same product is already among the results, the organic one is hidden so it is not shown twice.

While the ads are on their way the results wait (anti-flicker), at most a moment: the page always shows them, with or
without ads, and at the latest after 1.5 s.

In the search box, the suggestions panel gets **one** ad at the top (IRIOS page type `SEARCH_BAR`): the sponsored row
is a copy of a product suggestion with the advertised product's link, image and name. The auction goes 250 ms after
the shopper stops typing, before they press the magnifier.

Every ad carries its label ("Sponsored" or whatever the settings say) and the ⓘ button of «About this ad». Load,
viewability and click are reported to IRIOS Media; the "Add to cart" of a tile is not an ad click.

Ads are requested with or without consent: without it they are contextual (no identifiers and no session).

## Display

Each placement has a tag and, optionally, one of the automatic positions shared by every IRIOS Media integration (the
sidebar, right above or at the end of a category listing, inside the listing after the Nth product, before the product description or
before the related products). The *Category: …* positions are only placed on category pages and the *Product: …*
ones on product pages. All the placements of a page go in **a single auction**.

A placement without a position is placed by hand, in two ways:

- in a template: `<isinclude url="${URLUtils.url('Irios-Display', 'tag', 'brands')}" />`;
- in Page Designer: the **IRIOS Display** component, where the merchant picks the tag (see
  [Page Designer](#6-page-designer)).

On a page the cartridge does not classify (a landing, a brand page) the banner can be given its IRIOS page type
(`MERCHANDISING` is the usual one). Without a page type, or without what that type requires (the search of a search
page, the category of a category or product page), **no ads are requested**: the same rule as in every IRIOS Media
integration.

## Stores with their own theme

To place the ads, the cartridge has to find certain parts of your pages: the product grid, each product in it, the
bar with sorting and pagination, the category sidebar, the product description, the related products and the search
suggestions panel. It finds them by their CSS class, and out of the box it looks for the ones SFRA uses. **If your
storefront is SFRA or looks like it underneath, you don't need to do anything in this section.**

If your theme has its own HTML, some of those parts will have other names and the cartridge won't find them. When
that happens, the ad simply isn't shown: nothing breaks. You have two ways to fix it, and you can combine them.

### Option 1: tell the cartridge what your theme calls each part

In **Merchant Tools → IRIOS Media → Display → Theme selectors** there is one field per part. Each empty field shows,
in grey, what SFRA uses; write in it the CSS selector of your theme only for the parts that are different. This is
done from Business Manager, with no code and no new version of the cartridge.

Although the fields are on the Display page, Sponsored Products use them too. What each one is for:

- **Results grid** and **Product in the grid**: Sponsored Products are inserted *inside* the results, at their
  positions, so the cartridge needs to know where the grid is and what a product in it looks like. Display
  placements in or around the listing use them too.
- **Search suggestions** and **Product in the suggestions**: the sponsored row at the top of the search box
  suggestions is a copy of one of your product suggestions.
- **Sorting and pagination**, **Category sidebar**, **Product description** and **Related products**: only the
  automatic Display positions (*Category: bottom*, which goes after the pagination, *Category: sidebar*, *Product:
  description* and *Product: related*).

To find a selector, open the page in your browser, right-click the part and choose *Inspect*. Look for a class or an
id that only that part has, for example `.my-results-grid`. You can check it in the browser console with
`document.querySelectorAll('.my-results-grid')`: it should find exactly that part (for *Product in the grid*, one
per product).

### Option 2: place the Display ads by hand

Display ads don't need the automatic positions. Set the placement's position to **Manual only** and put it where you
want with the **IRIOS Display** component of Page Designer, or with `Irios-Display` in a template (see
[Page Designer](#6-page-designer) and [Display](#display)). Then the last four selectors above are not needed.

This doesn't work for Sponsored Products: they have to go inside the results and the suggestions, so for them
option 1 is the only one.

### One requirement for any theme

The cartridge adds its configuration and its JavaScript through SFRA's template hooks `app.template.htmlHead` and
`app.template.afterFooter`, which SFRA calls from `common/layout/page.isml`. If your theme has its own page layout,
it must keep calling those two hooks; otherwise IRIOS Media doesn't reach the page at all.

## Version and updates

Merchant Tools → IRIOS Media shows the installed version under the title of every page. While those pages are open,
the browser asks GitHub for the latest release (at most once every 12 hours, sending nothing about the store: no
referrer, no cookies) and, when it is newer, shows a notice with a link to its release notes. Turn it off in
*General → Updates → Tell me about new versions*.

B2C Commerce does not update cartridges by itself. To update:

1. Read the release's CHANGELOG section: it says whether the metadata changed or anything must be set up.
2. Upload the new cartridges as in [Upload](#1-upload). The safe way is a **new code version** with all the
   cartridges of the instance (yours, SFRA's and the new `int_irios` and `bm_irios`), activated in Administration →
   Site Development → Code Deployment: to undo, activate the previous code version again. Uploading over the active
   version takes effect at once and can only be undone by uploading the previous release.
3. If the CHANGELOG says so, import the metadata again ([Metadata](#2-metadata)): the stored settings are kept.
4. Check the version under the title of Merchant Tools → IRIOS Media, and the storefront as in
   [Verification](#verification-and-troubleshooting).

Versions follow [semantic versioning](https://semver.org): a patch only fixes, a minor version adds without breaking,
a major version may need changes in the store (its CHANGELOG says which).

## Verification and troubleshooting

In a browser on the storefront (a private window starts with no consent and no stored state):

| What | How to check |
|---|---|
| The cartridge is on | The page source has a `<script id="irios-config">` with the site's configuration (`consentMode`, the page type, `push`…). Missing: the integration is not enabled, the domain or Store ID is empty, `int_irios` is not in the site's cartridge path, or the theme does not call SFRA's template hooks |
| Consent | Before accepting, no request to the IRIOS Media domain loads the tracker. After accepting SFRA's dialog (mode `sfra`) or calling `window.IriosSfcc.setConsent(true)` (mode `external`), the tracker loads on the same page. `Irios-Context` (requested by the page, see the network tab) answers `{"consent": true, …}` |
| Events | With consent, the network tab shows the requests to the IRIOS Media domain for `page-view` and the event of the page (search, category, product, cart). Not on [sensitive](#sensitive-categories) pages |
| Sponsored Products | Search for a term that an active IRIOS Media campaign targets: the ads appear at their positions with the Sponsored label and the ⓘ button |
| Display | A category or product page with a placement of that position, or a page with the IRIOS Display component: the banner shows in its place (on the device it is set for) |
| Push | The service worker path answers JavaScript with no redirect, and the configuration has `push.serviceWorker`. With consent, the browser prompt appears after a purchase or after the number of pages set |
| Orders | An order placed with consent has *IRIOS Media uid* in its attributes (Merchant Tools → Ordering → Orders → the order → Attributes) |

**Common problems**

- **No Sponsored Products**: there must be active campaigns in IRIOS Media for the store whose keywords match the
  search, and products of the synced catalog. A position beyond the results shown goes at the end of the grid.
  Sponsored Products are only on search results and the search box, not on category listings.
- **A Display placement does not show**: *Category: …* positions only appear on category pages and *Product: …* on
  product pages; *Category: sidebar* only on desktop; check the placement's device; a page without a page type
  (a content page without the component's *Page type*) requests no ads; the store in IRIOS Media must have that page
  type associated; and the ad unit needs an active campaign.
- **Push prompt does not appear**: the alias and the path sent to IRIOS Media (see
  [Push notifications](#7-push-notifications)); consent; and the browser not having blocked notifications for the
  site. The prompt is shown once per visit and, if not answered, not again until *Ask again after (days)*: to test
  again, clear `irios_push_asked` from localStorage and the session storage of the site (or use a new private
  window).
- **Orders or customers do not reach IRIOS Media**: the API client lacks `c_irios_feed`, or the feed is not
  registered (code version not active, `int_irios` not in the site's path; Log Center → `CustomApiRegistry`).
  Customers only appear after they place an order having said yes, and orders only once confirmed and paid.
- **Nothing tracked in `sfra` mode**: SFRA's tracking consent dialog is not shown on the site, so nobody consents. Check
  that the content asset `tracking_hint` exists and is online.

### Caching

The storefront configuration (settings and page context, never visitor data) is part of the page HTML, so pages in
B2C Commerce's page cache keep the previous settings until they expire. To see a change at once, invalidate the
cache: Administration → Sites → Manage Sites → the site → *Cache* tab → invalidate the page cache (only needed when
*Enable Page Caching* is checked there). Consent and the
shopper's identifiers are never cached: they come from `Irios-Context` on every page.

### Logs

The cartridge logs to the custom log category **`irios`** (files `custom-irios-*.log`, and `customerror`/`customwarn`):
invalid settings, why push is off, an IRIOS uid that could not be kept on an order, a feed failure, and (at info
level) each settings save. Read them in the Log Center or in Administration → Site Development → Development Setup →
Log Files. To see info messages: Administration → Operations → Custom Log Settings → *Custom Log Filters*: Log Category
`irios` (without the `custom.` prefix), Log Level INFO, *Add*; under *Log Files* also tick INFO; *Save*.

## Development

```bash
npm install
npm test   # mocha (cartridge scripts and controllers, dw.* stubbed) + vitest (storefront JS in jsdom)
```

The storefront JS (`cartridges/int_irios/cartridge/static/default/js/irios.js`) is plain ES5 with no build step.

### Releasing

1. Set the version (x.y.z) in `package.json` and in `cartridges/bm_irios/cartridge/scripts/irios/version.js`, and
   rename the CHANGELOG's *Unreleased* section to it (`## x.y.z - YYYY-MM-DD`). `npm test` checks they match.
2. Commit, then `git tag x.y.z && git push origin main x.y.z`. The *Release* workflow runs the tests, builds the zip
   with `bin/package.sh` and publishes the GitHub release with it and the CHANGELOG section as its notes (no section,
   no release). The Business Manager notice compares with the tag of the latest release.

`bin/package.sh` alone builds the same zip locally, in `dist/`.

### Sandbox

Tested on a B2C Commerce sandbox with SFRA 8 (RefArch).

- `dw.json` and `bin/upload.sh [metadata]`: see [Upload](#1-upload).
- Then, in Business Manager: the steps of the [Setup checklist](#setup-checklist).
- `e2e/run.sh [site]`: end to end with Playwright (in Docker) against the sandbox's storefront, with an IRIOS Media
  simulator (`e2e/irios-stub.js`): page types and events while browsing, the product and its variant, add to cart,
  cart and checkout (no payment, no order). The site needs IRIOS Media enabled with the domain `shop.irios.test` and
  consent "always". It runs on the storefront's own host (`….my.commercecloud…`, where the sandbox redirects its SEO
  URLs).
- `E2E_SPEC=consent-sfra.spec.mjs e2e/run.sh`: the "sfra" consent mode (the site with Consent = SFRA tracking consent):
  nothing before answering SFRA's tracking consent dialog or after "No"; after "Yes", the tracker starts on the same
  page and the events go out.

## License

[GPL-2.0-or-later](LICENSE).
