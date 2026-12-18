# IRIOS Media for Salesforce B2C Commerce (SFRA)

These cartridges connect a Salesforce B2C Commerce storefront built on SFRA with IRIOS Media, the retail media
network. With them, your storefront sends shopper events to IRIOS Media and shows Sponsored Products, display ads
(image and video) and push notifications.

There are two cartridges. A *cartridge* is a package of code for B2C Commerce, and the *cartridge path* is the
ordered list of cartridges that a site (or Business Manager) uses.

| Cartridge | What it does | Cartridge path |
|---|---|---|
| `int_irios` | Runs on the storefront. It adds the tracker, the events, the ads, push notifications and consent. It also keeps the IRIOS browser id on each order, records consent withdrawals, and serves the feed of orders, customers and withdrawals that the sync service reads | The site's: `int_irios:app_storefront_base` |
| `bm_irios` | Adds the menu *IRIOS Media* to Business Manager. It holds every setting of the integration, and it shows the Sponsored Products positions and the Display placements as tables | Business Manager's: `bm_irios:int_irios` |

> Settings in Business Manager, the page type of every page, consent, the shopper events, Sponsored Products (results
> and search box), Display placements, push notifications, sensitive categories and «About this ad». Checked end to
> end on a B2C Commerce sandbox with SFRA 8.

### How your data reaches IRIOS Media

The IRIOS Media sync service reads your catalog with your store's API client, through the Admin APIs of SCAPI (the
Salesforce Commerce API). The sync service is the only one that sends anything to IRIOS Media.

**The sync service reads the orders, the customers and the consent withdrawals from this cartridge**, at
`/custom/irios-feed/v1`. This is a *Custom API* of SCAPI: an API endpoint that a cartridge adds to SCAPI. The
cartridge hashes the identifiers before it answers, so the service never receives an email, a phone or a name in
clear.

With the shopper's consent, the cartridge also keeps the IRIOS browser id on each order (`Order.custom.iriosUid`).
This lets IRIOS Media attribute the purchase to the ads the shopper saw. When a shopper withdraws their consent, the
cartridge records it, and IRIOS Media erases what it holds about that shopper; see
[When the shopper withdraws consent](#when-the-shopper-withdraws-consent).

**Stock changes from sales arrive within seconds.** When an order is placed, the cartridge tells the sync service which
products it took stock from (only their ids), so a product that runs out stops being advertised right away instead of
at the next periodic read. There is nothing to configure: the notice goes to
`https://<IRIOS Media domain>/v1/webhooks/salesforce/<Store ID>`, signed with a secret the cartridge generates the first
time and keeps in the custom object `IriosSyncSecret`. The sync service reads that secret from the feed
(`GET …/sync`) with the API client you already gave it. The notice has a 2-second timeout and never stops an order:
if it fails, the periodic read still catches the change.

## Setup checklist

This is the full list of steps, in order. Follow it on each instance: sandbox, staging and production. Each step
links to a section with the details.

**Before you start, IRIOS Media gives you:**

- the IRIOS Media domain;
- the Store ID;
- an ad unit ID and auth for each Sponsored Products position, each Display placement and push notifications.

**Steps:**

1. **Upload the cartridges** `int_irios` and `bm_irios` to the code version that has SFRA (usually the active one).
   See [Upload](#1-upload).
2. **Activate that code version** if it is not the active one, in Administration → Site Development → Code
   Deployment.
3. **Import the metadata** (`metadata/site_import`) in Administration → Site Development → Site Import & Export. See
   [Metadata](#2-metadata). Import it again after every version whose CHANGELOG says so.
4. **Set the storefront cartridge path** of each site. Put `int_irios` before SFRA, for example
   `int_irios:app_storefront_base`. See [Cartridge paths](#3-cartridge-paths-and-permissions).
5. **Set the Business Manager cartridge path** to `bm_irios:int_irios`.
6. **Give permissions.** Give the *IRIOS Media* modules to the Business Manager roles that will manage them.
7. **Fill in the settings** in Merchant Tools → IRIOS Media. Start with *General* (enable, domain, Store ID, consent,
   sensitive categories). Then fill in *Sponsored Products*, *Display (Image and Video)* and *Push Notifications*. See
   [Settings](#4-settings).
8. **Set up consent.** If the mode is *SFRA tracking consent*, make sure SFRA's tracking consent dialog is shown on
   the site. If you use a consent platform, make it call `window.IriosSfcc.setConsent()`. See [Consent](#5-consent).
9. **Page Designer** (optional). Use the *IRIOS Display* component for placements without an automatic position. See
   [Page Designer](#6-page-designer).
10. **Push notifications** (only if you use them). Create the pipeline alias `irios-sw` for `Irios-ServiceWorker`,
    and send IRIOS Media the exact path of the service worker. See [Push notifications](#7-push-notifications).
11. **Give the sync service access.** Create an Account Manager API client for IRIOS Media, and send IRIOS Media what
    it needs. See [Sync service access](#8-sync-service-access-the-feed).
12. **Check it** in a browser. See [Verification and troubleshooting](#verification-and-troubleshooting).

Until the integration is enabled and has a domain and a Store ID, the storefront stays exactly as it is without the
cartridge. So you can install everything first and switch it on at the end.

## 1. Upload

This section explains how to get the cartridges onto your instance. There are two ways: the script in this
repository, or the deploy tool you already use.

A *code version* is a folder on the instance with the whole set of cartridges the sites run. Only one code version
is active at a time.

### Get the cartridges

You can use either of these:

- **The zip of the latest release.** Download it from *Assets* in
  [Releases](https://github.com/IRIOSMedia/iriosmedia-salesforce-cartridge/releases). The file is
  `iriosmedia-salesforce-cartridge-<version>.zip`, and it contains the cartridges, the metadata, `bin/upload.sh` and
  this README.
- **A clone of this repository** at the tag of a release (`git checkout <version>`). Always use a tag, never an
  untagged commit.

### Option 1: upload with `bin/upload.sh`

Use this option if you don't have a deploy tool of your own. The script needs bash, `curl`, `zip` and `python3`.

1. Copy `dw.json.example` to `dw.json`. The file `dw.json` is git-ignored, so your access key stays out of git.
2. Fill in `dw.json`:

   | Key | Value |
   |---|---|
   | `hostname` | The instance host, for example `xxxx-001.dx.commercecloud.salesforce.com`. Do not include `https://` |
   | `username` | A Business Manager login (email) |
   | `password` | An **access key** of that user, not their password. To create one, go to Business Manager → *My Profile* (bottom left) → *Access Keys: Manage Access Keys*, and generate a key with the scope **WebDAV File Access and UX Studio** |
   | `code-version` | The code version that has the storefront's SFRA cartridges. This is usually the active one (Administration → Site Development → Code Deployment). Remember that a code version holds the whole set of cartridges: if you upload to a new, empty one and activate it, the site is left without SFRA |

3. Run the script:

   ```bash
   bin/upload.sh            # int_irios and bm_irios → Cartridges/<code-version>/ (replaces them)
   bin/upload.sh metadata   # the same, plus metadata/site_import → Impex/src/instance/irios-metadata.zip
   ```

The script does not activate the code version, and it does not change any cartridge path. If you upload to the
active version, the change takes effect at once on the sites whose cartridge path has the cartridges.

### Option 2: upload with your own deploy

Use this option if you already deploy with a tool such as `sfcc-ci`, `b2c-tools`, Prophet / the VS Code uploader or
a CI pipeline.

1. Deploy `cartridges/int_irios` and `cartridges/bm_irios` together with the rest of your cartridges, in the same
   code version.
2. For the metadata, zip a folder that contains `meta/` (the content of `metadata/site_import`). Upload it in Site
   Import & Export, or import it with your tool's site import.

## 2. Metadata

The metadata adds the custom attributes and the custom object type that the cartridges need to store their settings
and their data. Every instance needs it.

To import it:

1. Go to Administration → Site Development → **Site Import & Export**.
2. Under *Import*, select `irios-metadata.zip`. The file is there if you ran `bin/upload.sh metadata`; otherwise,
   upload it with *Upload* on that page.
3. Import it.

The metadata is instance-wide: it extends system objects and defines one custom object type, so it applies to every
site. It adds:

- The site preferences that hold the IRIOS Media settings (`irios…`). You edit them only in Merchant Tools → IRIOS
  Media.
- Two order attributes, in the attribute group *IRIOS Media* of the order:
  - `Order.custom.iriosUid`: the IRIOS browser id when the order was placed. It is stored only with consent.
  - `Order.custom.iriosConsent`: whether the shopper had consented.
- `Profile.custom.iriosConsent`: the customer's latest answer to IRIOS Media. It becomes yes when the logged-in
  customer's consent is granted, no when they withdraw it, and it takes their answer at every order (an order without
  consent after a yes is a withdrawal). The feed uses it to give only the customers whose latest answer is yes.
- The custom object type `IriosRevocation` (`custom-objecttype-definitions.xml`): one record per consent withdrawal,
  for the browser and for the logged-in customer, with only hashed identifiers (never an email or a phone in clear).
  The sync service reads them so that IRIOS Media erases those shoppers. You can see them in Merchant Tools → Custom
  Objects → Custom Object Editor, type *IriosRevocation*. They are site-scoped, so each site has its own.
  They are only a mailbox for the sync service, which reads them every few minutes, so B2C Commerce deletes each one
  90 days after it was written.

Import the metadata again after every version that changes `metadata/`; the CHANGELOG tells you when. The import only
adds and updates attributes and types, so your stored settings and records are kept.

## 3. Cartridge paths and permissions

Each cartridge must be in the right cartridge path, and the people who manage IRIOS Media need permission to see its
menu. Every site and every Business Manager user who manages IRIOS Media needs this.

### Storefront

Go to Administration → Sites → Manage Sites → the site → *Settings* → Cartridges.

Put `int_irios` **before** SFRA's cartridge: `int_irios:app_storefront_base`. If you have other cartridges, it can
look like `app_custom_x:int_irios:plugin_y:app_storefront_base`.

Why the order matters: `int_irios` extends SFRA's controllers (Home, Search, Product, Cart, Checkout,
CheckoutServices, Order) with `server.append` / `server.prepend`. Cartridges to its left keep working, as long as
they extend those controllers (`module.superModule`) instead of replacing them.

The cartridge also has to be in the site's path for the [feed](#8-sync-service-access-the-feed) to exist.

### Business Manager

Go to Administration → Sites → Manage Sites → *Business Manager - Manage* → *Settings* → Cartridges. Add
`bm_irios:int_irios` to whatever is already there.

`bm_irios` needs `int_irios` in its path because it validates your settings with the storefront's own rules, which
are in `int_irios`.

### Permissions

1. Go to Administration → Organization → Roles & Permissions → the role → *Business Manager Modules*.
2. Select the site (or all of them).
3. Tick the *IRIOS Media* modules: General, Sponsored Products, Display (Image and Video), Push Notifications.

Administrators need this too: the menu Merchant Tools → IRIOS Media does not appear until the role has these modules.
If the menu does not show, log out and log in again.

## 4. Settings

This section describes every setting of the integration. You need it once to set up the store, and again whenever
IRIOS Media gives you a new ad unit.

The settings are in Merchant Tools → **IRIOS Media**. Select the site first: each site has its own settings. There is
one page per group of settings. The names of the settings are the same in every IRIOS Media integration, and they are
always in English.

Each page validates your values with the storefront's rules. While a value is invalid, the page saves nothing.

### General

| Setting | What it does |
|---|---|
| Enable IRIOS Media | The main switch. You cannot save it on without the domain and the Store ID |
| IRIOS Media domain | The domain of the IRIOS Media scripts, without `https://` and without a path. IRIOS Media gives it to you |
| Store ID | The numeric ID of your store in IRIOS Media. IRIOS Media gives it to you |
| Consent | How the cartridge learns the shopper's consent. `sfra` (default): SFRA tracking consent. `external`: a consent platform (OneTrust, Cookiebot…) calls `window.IriosSfcc.setConsent(true \| false)` when the shopper decides. `google_consent_mode`: the store's cookie banner sets Google Consent Mode v2. `always`: consent is handled elsewhere. See [Consent](#5-consent) |
| *Privacy:* Sensitive categories | The site catalog categories whose products may reveal a shopper's health. You check them in a list of the catalog that stays folded until you open it, with a filter for large catalogs. See [Sensitive categories](#sensitive-categories) |
| *Privacy:* Treat all searches as sensitive | Off by default. Search terms are free text, so you can turn this on to make searches sensitive too |
| *Updates:* Tell me about new versions | On by default. These pages show a notice when GitHub has a newer release. See [Version and updates](#version-and-updates) |

### Sponsored Products settings

| Setting | What it does |
|---|---|
| Enable Sponsored Products | Turns Sponsored Products on. You need at least one position to enable it |
| Sponsored label | The label shown on each ad. If it is empty, the storefront shows "Sponsored" in the storefront language |
| Search results positions | A table with one row per Sponsored Products ad unit that IRIOS Media gives you. Each row has the position in the results grid (1–50), the ad unit ID and the auth |

### Display (Image and Video)

Turn it on with *Enable Display*. Then add the *Placements* in the table. A *placement* is one spot on your pages
where a display ad can appear. You need at least one placement to enable Display.

| Column | What it means |
|---|---|
| Tag | Your name for the placement. Use lowercase letters, numbers, `-` and `_`, and make it unique. Templates and Page Designer use this tag to refer to the placement. If you leave it empty and choose a position, the page fills it with the name of that position's ad unit (`plp-top`, or `plp-top-mobile` on a Mobile row); a tag you type yourself is never changed |
| Format | Image or Video, the same as the ad unit in IRIOS Media |
| Device | All, Desktop or Mobile |
| Ad unit ID, auth | The ones of the Display ad unit. IRIOS Media gives them to you |
| Position | Where the ad goes: one of the positions in [Display](#display), or *Manual only*. Each one shows the name of its ad unit in IRIOS Media, for example *Category: top (plp-top)*. *Category: sidebar* is desktop only, because on phones the sidebar is the filter panel and stays hidden until the shopper opens it. *Manual only* means you place it yourself with a template include or Page Designer |

After the table there is *Grid: after product* (6 by default). For the position *Category: in grid*, the placement
goes after this product of the listing.

The page also has *Theme selectors*. You only need them if your storefront's theme does not render SFRA's markup;
see [Stores with their own theme](#stores-with-their-own-theme).

### Push Notifications

| Setting | What it does |
|---|---|
| Enable Push Notifications | Turns push notifications on |
| Ad unit ID, Ad unit auth | The ones of the push ad unit. IRIOS Media gives them to you. They are required to enable push |
| When to ask for permission | After a purchase (the default), or After a number of pages |
| Number of pages | 2 by default |
| Ask again after (days) | When to ask again if the shopper said no ("NO" in the invitation, or the browser's prompt closed without allowing). 30 by default. With 0, the shopper is asked on every visit. A shopper who leaves without answering is asked again on the next visit |

Push also needs the service worker alias; see [Push notifications](#7-push-notifications).

### Where the settings are stored

The pages store the settings as site preferences (`irios…`, see `metadata/`), and the storefront reads them from
there. These preferences are not shown in Site Custom Preferences, so you edit them in one place only. The positions,
the placements and the theme selectors are stored as JSON in them.

A stored value could still be invalid, for example if it was imported. In that case the storefront leaves it out and
logs it (log category `irios`), and the settings page shows a warning.

### When changes take effect

Changes apply at once to new page renders. Pages that are already in the page cache keep the old configuration until
they expire; see [Caching](#caching).

## 5. Consent

This section explains how the cartridge learns whether the shopper consents. Every store needs to choose one of the
three modes below in *General → Consent*.

Without consent there is no tracker and nothing identifies the shopper. Ads may still be shown, but they are
contextual. The server reads consent in one of these ways:

### `sfra` (default): SFRA's tracking consent dialog

Use this mode if your site shows SFRA's own tracking consent dialog.

When the shopper answers the dialog, SFRA posts the answer to `ConsentTracking-SetConsent` (`SetSession` before
SFRA 7) and keeps it in the session. The cartridge reads it there. After "Yes", the tracker starts on the same page.

For this to work:

- **The dialog must be shown on the site.** If the site never shows the dialog, nobody consents and nothing is
  tracked.
- **The dialog's text must exist.** The dialog is SFRA's, and its text is the content asset **`tracking_hint`**
  (Merchant Tools → Content → Content Assets). It must exist and be online in the site's library.
- **Keep tracking off by default.** Keep *Tracking (Default for New Storefront Session)* on **Disabled** (Merchant
  Tools → Site Preferences → Privacy), so nothing is tracked before the shopper answers.

### `external`: a consent platform

Use this mode if you have a consent platform (OneTrust, Cookiebot, your own banner).

The platform must call `window.IriosSfcc.setConsent(true)` or `window.IriosSfcc.setConsent(false)` when the shopper
decides, and again whenever they change their mind. The call stores the `irios_consent` cookie (`1` yes, `0` no,
kept for a year), and the server reads that cookie. Withdrawing consent also cancels the push subscription.

### `google_consent_mode`: Google Consent Mode v2

Use this mode if your cookie banner sets Google Consent Mode v2, as most banners do (Google requires it for its own
ads). There is nothing else to do: the cartridge reads the consent commands your banner adds to `dataLayer`.

The shopper consents when `ad_storage` is `granted` and neither `ad_user_data` nor `ad_personalization` is `denied` (a
banner that does not set these two is judged by `ad_storage` alone). Until the shopper answers there is no consent.
Only the shopper's answer (a consent `update`) can withdraw consent: a default of `denied`, which many banners set
again on every page before they apply the answer they kept, is not a withdrawal. The answer is kept in the
`irios_consent` cookie, as in the `external` mode, and the server reads it.

The cookie is shared by every tab of the browser. A page stores an answer only when the banner gives a new one, and
when the shopper answers in another tab, the pages already open follow that answer. For example, a shopper has the
store open in two tabs and rejects the cookies in the second one: the first tab stops tracking too, instead of putting
back its older "yes".

### `always`: consent handled elsewhere

In this mode every visitor counts as consenting. Use it only when consent is collected and enforced elsewhere, for
example when the page is not served without it.

### When the shopper withdraws consent

A shopper who says no after having said yes has the right to have their data erased. IRIOS Media erases it as soon
as it learns about the withdrawal, so the cartridge records every withdrawal where the sync service reads it. This
works the same in the `sfra`, `external` and `google_consent_mode` modes, with nothing to set up besides the [metadata](#2-metadata).

What happens:

1. The shopper withdraws consent: they answer no in SFRA's dialog, or the consent platform calls
   `window.IriosSfcc.setConsent(false)`.
2. The storefront JS stops tracking at once and posts to `Irios-Revoke`. The server takes the browser id from the
   request's own IRIOS cookie (`irs1P`), checks that it is a valid id and that the consent is really withdrawn, and
   records the withdrawal of that browser. If a customer is logged in, it records theirs too, with their customer
   number, email and phone hashed exactly as in the feed, and their latest answer becomes no
   (`Profile.custom.iriosConsent`).
3. The storefront JS then clears the IRIOS cookies, so the browser is forgotten.
4. The sync service reads the withdrawal from the feed ([`revocations`](#what-the-feed-serves)) and IRIOS Media
   erases that browser and that customer.

Each withdrawal is recorded once. A browser that consents again gets a new IRIOS id, and a customer who says yes
again and later withdraws again is given to the sync service again. Another tab of the store that was still open
with the old consent sends the withdrawal again once it learns of it, but by then the first tab has removed the IRIOS
cookie: without a browser id, a customer whose latest answer is already no is not recorded again.

**Buying without consent after a "yes".** A customer whose latest answer is yes and who then places an order without
consent withdraws it too. For example, they accepted the cookies on their laptop and later buy from their phone,
where they never accepted them. Their order is sent without identifiers, and the cartridge records a withdrawal of
that customer (their hashed identifiers, with no browser id), so IRIOS Media erases them. A customer whose latest
answer was not yes is not withdrawn: the order without consent is only their new answer.

The customer's latest answer counts: it is yes when their consent is granted while they are logged in, no when they
withdraw it, and their answer at each order. The feed only gives the customers whose latest answer is yes.

## 6. Page Designer

This section is optional. You need it only if you want to place Display ads by hand in pages built with Page
Designer, usually for placements with the position *Manual only*.

The cartridge adds one component, **IRIOS Display** (group *irios*). It is an empty slot that the storefront
JavaScript fills with the ad of a Display placement. It has two fields:

- *Tag*: the tag of a placement in Merchant Tools → IRIOS Media → Display (usually one with the position *Manual
  only*). An unknown tag renders nothing.
- *Page type*: fill it in only on pages the cartridge does not classify by itself. Use `HOMEPAGE` for a home page
  built in Page Designer, and `MERCHANDISING` for a landing, a brand page or a selection. Leave it empty on category,
  product and search pages. See [Page type](#page-type) for why it matters.

The component is plain markup with no layout of its own, so it works the same with SFRA's Bootstrap 4 layouts and
with SFRA 8's Bootstrap 5 layouts. It is available once `int_irios` is in the site's cartridge path. It is the only
component the cartridge has.

## 7. Push notifications

This section is for stores that use push notifications. If you don't, you can skip it.

With consent, the shopper is invited to subscribe at the moment the settings say: after a purchase (on the order
confirmation page) or after a number of pages of the visit. The invitation appears at most once per visit, and never
on the page of a sensitive category or product, because the subscription carries the shopper's identifiers. If the
shopper says no, it does not appear again until the configured number of days has passed; if they leave without
answering, it appears again on the next visit. The IRIOS Media loader takes care of the subscription itself, and
withdrawing consent cancels it.

### The service worker

Push notifications need a *service worker*: a script that the browser registers and that receives the
notifications. Its location matters, and this is why you need one extra step in Business Manager.

The browser registers the service worker with its default *scope*: the directory of its URL. The service worker only
works on the pages inside that directory. The cartridge serves it at `Irios-ServiceWorker`, but its pipeline URL
(`/on/demandware.store/…`) covers no storefront page. B2C Commerce does not allow the `Service-Worker-Allowed` header
that would widen the scope.

The solution is a *pipeline alias*: a short storefront URL that B2C Commerce maps to a controller route.

1. In Business Manager, with the site selected, go to *Merchant Tools → SEO → URL Rules → Pipeline URLs* (pipeline
   aliases). Create the alias `irios-sw` for the pipeline `Irios-ServiceWorker`. An alias cannot contain a dot, so it
   cannot be `sw.js`.
2. The service worker is now at `/s/<SiteID>/irios-sw` on a storefront under `/s/<SiteID>/` (on a sandbox,
   `/s/RefArch/irios-sw`), or at `/irios-sw` with a hostname alias. It is served there with no redirect, and its
   directory covers the storefront.
3. **Send IRIOS Media that path, with its leading `/`**, so IRIOS Media sets it as the service worker of your store.
   Do not send a relative name (`sw.js`, `irios-sw`): it is resolved against each page and breaks. You can see the
   path the storefront uses in its configuration: `push.serviceWorker` in the `#irios-config` script of the page
   source.

**To check it**, open `https://<your storefront>/s/<SiteID>/irios-sw` (or `/irios-sw`). It must answer JavaScript
directly, with no redirect. A 404 means push is not enabled or the integration is not configured.

Use the pipeline alias, not a static mapping. B2C Commerce serves static mappings through a redirect, and browsers
only register a service worker that is served directly. Without the alias, push notifications stay off on the
storefront (there is no `push.serviceWorker` in the configuration), and the `irios` log says why.

## 8. Sync service access (the feed)

The IRIOS Media sync service needs read-only access to your instance. It reads the catalog with the Admin APIs of
SCAPI, and the orders and customers with the cartridge's feed. Every store needs this step; without it, IRIOS Media
has no catalog to advertise.

To give it access, you create an *API client*: a set of credentials (an ID and a secret) that a service uses to call
SCAPI. Its *scopes* decide which APIs it may call.

### Create the API client in Account Manager

An Account Manager admin of your organization does this.

1. In Account Manager, go to API Client → *Add API Client*.
2. Enter a display name (for example "IRIOS Media sync") and a password. That password is the **client secret**.
3. Under *Roles*, add **Salesforce Commerce API**, with the instance in its tenant filter (`<realm>_<instance>`, for
   example `abcd_prd`).
4. Under *Allowed Scopes*, enter `sfcc.catalogs sfcc.products c_irios_feed`. The read-only scopes are enough; the
   `.rw` variants also work. It does **not** need `sfcc.orders` or `sfcc.customerlists`.
5. Under *Default Scopes*, enter the same.
6. Set *Token Endpoint Auth Method* to `client_secret_basic`.
7. Save, and note the **API client ID**.

### Make sure the feed is registered

The feed is a Custom API of SCAPI that ships in `int_irios` (`rest-apis/irios-feed`). B2C Commerce registers it when
both of these are true:

- the code version that contains it is **active**;
- `int_irios` is in the site's cartridge path.

Registration errors appear in the Log Center under `CustomApiRegistry`.

The scope `c_irios_feed` and the registered feed give the sync service the orders, the customers and the consent
withdrawals; with the catalog scopes alone, it syncs the catalog only.

### What to send IRIOS Media

| | Where to find it |
|---|---|
| API client ID | Account Manager |
| Client secret | The one you set. **Send it by a secure channel**, never in a plain email or chat |
| Short code | Administration → Site Development → Salesforce Commerce API Settings |
| Organization ID | The same page: `f_ecom_<realm>_<instance>` |
| Site ID | Administration → Sites → Manage Sites (for example `RefArch`). Each site is one IRIOS Media store |
| Catalog ID | The site catalog: Merchant Tools → Products and Catalogs → Catalogs |
| Product URL pattern | The public URL of a product, with its ID as `{id}`, for example `https://www.example.com/{id}.html`. IRIOS Media needs it because SCAPI does not give the SEO URL |
| Catalog language and brand attribute | Only if the product texts are not in the default locale, or the brand is not in the standard `brand` attribute |
| Service worker path | Only for push. See [above](#7-push-notifications) |

### What the feed serves

This section is for reference: it explains what the feed sends, so you can check it against your privacy rules.

The cartridge serves the orders, the customers and the consent withdrawals of the site as a **Custom API of SCAPI**,
not through the storefront. There are two reasons: a storefront session cannot read somebody else's order, and this
data must not be reachable from the storefront at all.

```
GET /custom/irios-feed/v1/organizations/{organizationId}/orders?siteId=…&c_updatedSince=…&c_cursor=…&c_limit=…
GET /custom/irios-feed/v1/organizations/{organizationId}/customers?siteId=…&c_updatedSince=…
GET /custom/irios-feed/v1/organizations/{organizationId}/revocations?siteId=…&c_updatedSince=…&c_cursor=…&c_limit=…
GET /custom/irios-feed/v1/organizations/{organizationId}/sync?siteId=…
```

`/sync` answers `{"webhookUrl": "…", "webhookSecret": "…"}`: where the cartridge sends its stock notices and the
secret it signs them with (both `null` when IRIOS Media is not set up on the site).

The first three take the same parameters: `c_updatedSince` (ISO 8601; everything when it is not given), `c_limit` (1 to
500, 100 by default) and `c_cursor` (the `nextCursor` of the previous page). Each answers
`{"data": […], "nextCursor": "…" | null}`.

**Nothing personal leaves in clear.** The cartridge hashes the identifiers before it answers:

- The email: SHA-256 of the trimmed, lowercased email.
- The phone: SHA-256 of the phone in E.164 (the international format, `+` and digits).

This is the same as the IRIOS Media plugin for WooCommerce and the module for Magento. Of the address, only the
country, the region and the postcode are sent, because they are IRIOS Media traits.

If the cartridge cannot turn a phone into E.164, it does not send the phone at all. A wrong number, once hashed,
would be somebody else's identifier. National numbers are converted for the countries listed in
`scripts/irios/identity.js`. For any other country, the shopper's phone must be written in international format
(+34…).

**Orders** are the confirmed and paid ones. Orders with a product of a [sensitive
category](#sensitive-categories) are left out. Because of this, a page of results may have fewer than `c_limit`
orders: keep following `nextCursor` until it is null. Orders keep the IRIOS browser id (`Order.custom.iriosUid`) and
the consent (`Order.custom.iriosConsent`) from the moment they were placed. An order placed with consent carries the
shopper's hashed identifiers (`uids`) and the traits of the billing address; an order placed without consent is the
purchase alone, with every uid null and no address.

Each order carries its amounts in two ways. The first set follows the site's taxation policy: `gross` says whether
`subtotal`, `shipping`, `discount` and each line's `price` include taxes. The second set is always **without taxes**,
taken as B2C Commerce computed it line by line, with each line's own tax rate. So it is exact also on a site with
tax-included prices and an order that mixes tax rates (for example, clothes at 21 % and books at 4 %):

| Field | What it is |
|---|---|
| `subtotalNet` | The lines before any discount, without taxes and without shipping |
| `discountNet` | Product and order discounts, without taxes, as a positive amount |
| `shippingNet` | Shipping after its discounts, without taxes |
| `taxTotal` | All the taxes: products and shipping |
| `total` | What the shopper paid. It always equals `subtotalNet - discountNet + shippingNet + taxTotal` |

Each line (`items`) has its `quantity`, its `taxRate` (0.21 is 21 %) and its amounts for **all its units**:
`netPrice`, `grossPrice` and `tax` before discounts, and `adjustedNetPrice`, `adjustedGrossPrice` and `adjustedTax`
after the discounts on that product. Discounts on the whole order are not split into the lines; they are in the
order's `discountNet`. The same amounts per unit are `unitPriceNet`, `unitPriceGross`, `adjustedUnitPriceNet` and
`adjustedUnitPriceGross` (the line divided by its quantity, with 4 decimals).

For example, two shirts at 12.10 (21 % tax included) with 10 % off, one book at 11.00 (10 % tax included), 10 % off
the whole order and 4.84 of shipping:

```json
{
  "gross": true,
  "subtotalNet": 30.0, "discountNet": 4.8, "shippingNet": 4.0, "taxTotal": 5.14, "total": 34.34,
  "items": [
    { "productId": "SHIRT", "quantity": 2, "taxRate": 0.21, "netPrice": 20.0, "adjustedNetPrice": 18.0,
      "unitPriceNet": 10.0, "adjustedUnitPriceGross": 10.89, "…": "…" },
    { "productId": "BOOK", "quantity": 1, "taxRate": 0.1, "netPrice": 10.0, "adjustedNetPrice": 10.0, "…": "…" }
  ]
}
```

Each order also says how it was paid and shipped, by the names the shopper saw at the checkout: `paymentMethod` is
the name of each payment method (Business Manager → Merchant Tools → Ordering → Payment Methods; its ID when the
method no longer exists) and `shippingMethod` the display name of each shipment's shipping method. When there is more
than one, for example a gift certificate and a credit card, they go together once each, as in
`"Gift Certificate, Credit Card"`. Each is null when the order has none.

**Customers** are the registered shoppers whose latest answer to IRIOS Media is yes
(`Profile.custom.iriosConsent`; see [When the shopper withdraws consent](#when-the-shopper-withdraws-consent)).

**Revocations** are the consent withdrawals recorded since `c_updatedSince`, oldest first. Each one tells IRIOS Media
whom to erase, with the same `uids` as an order:

```json
{
  "id": "customer-00012345",
  "revokedAt": "2026-11-19T10:15:00.000Z",
  "uids": { "crm": "00012345", "emailSha256": "…", "phoneSha256": "…", "browserId": null }
}
```

A browser's withdrawal has `"id": "browser-<browserId>"` and only `browserId`; a customer's has
`"id": "customer-<customer number>"` and their customer number, email and phone hashes. The `id` stays the same for
that browser or customer, and `revokedAt` moves forward when a customer withdraws again after a new yes.

## Events

This section is for reference: it lists what the storefront sends to IRIOS Media as the shopper browses. Nothing here
needs to be set up.

With consent, the storefront sends IRIOS Media these events:

| Event | When |
|---|---|
| `page-view` | Every page |
| `category-view` | Category listing, with the category path |
| `search` | Search results, with the search |
| `product-view` | Product page (a master product counts as its default variant, or the first in stock) and each variant chosen |
| `add-to-cart`, `remove-from-cart` | Adding, removing or changing the quantity of a cart line (the difference) |
| `cart-view` | Cart page, with its lines |
| `checkout-step` | Checkout |

Logged-in shoppers are identified with their customer number (`CRM`), the SHA-256 of their email and the SHA-256 of
their phone in E.164. A phone written in national format is converted for the countries listed in
[What the feed serves](#what-the-feed-serves); for any other country it must be written in international format
(`+34…`), or it is not sent.

To send your own events, call `window.IriosSfcc.track({id, value})`.

## Sensitive categories

This section is for stores that sell products related to health. If your catalog has none, you can skip it.

What a shopper looks at or buys may reveal their health. Health is a special category of personal data (GDPR art. 9),
and ads may not be based on profiles built with it (DSA art. 26.3). So the cartridge lets you mark those categories,
and then it stops using them to identify or profile the shopper.

### How to mark them

Go to Merchant Tools → IRIOS Media → *General → Privacy*. Under *Sensitive categories* you see one line that sums up
what is marked, for example "2 categories marked: Health, Beauty > Skin", or "No sensitive categories".

1. Click **Show categories**. You see the categories of the site catalog, in the same order as in the catalog, each
   with its name and its ID in small print. Offline categories are there too, marked "offline", so you can mark them
   before they go live.
2. Open a branch with the small arrow next to it. Branches that hold a marked category are already open.
3. If the catalog is large, type in the **Filter** box part of a name or an ID, for example "vitamin". Only the
   matching categories stay, with the branches that lead to them. Empty the box to see the whole list again.
4. Check the categories you want, and click **Save**.

When you check a category, everything below it shows checked, greyed out and marked "included". You do not need to
check those one by one: the marked category covers them all, also the ones you create later. Uncheck it and they go
back to how they were. Only the categories you check yourself are saved. To unmark everything, uncheck them all and
save.

If a marked category was deleted from the catalog, the page shows it in a yellow box. It covers no product any more,
so it is removed the next time you save the page. If the site catalog cannot be read, nothing is removed.

With very large catalogs (more than 5,000 categories, or more than 12 levels deep) the list stops there and says so.
Mark a category higher up to cover the ones below it. Categories marked outside the list are still shown, below it,
so nothing is lost when you save.

By default no category is marked, and *Treat all searches as sensitive* is off.

- A marked category covers every category below it, including the ones you create later.
- A product is sensitive when any of its categories in the site catalog is sensitive. This includes its category
  assignments and its primary category, and, for a variant, its master's too.
- With *Treat all searches as sensitive*, search results and the search box are sensitive too.

### What changes on sensitive pages

- **Events.** A sensitive page sends no `page-view`, `category-view`, `search` or `product-view`. It also does not
  send the variants chosen on it, nor custom events (`window.IriosSfcc.track`). The IRIOS tracker is not even loaded
  for it. Sensitive pages are:
  - a sensitive category listing, and a search inside one;
  - the page of a sensitive product, or of a master with a sensitive variant;
  - searches, when so configured.

  Events with products (`cart-view`, `add-to-cart`, `remove-from-cart`) keep only the products that are not
  sensitive, and they are not sent when none is left. Checkout steps carry no products, so they are sent.

  The server decides all this. So cached pages carry only whether the page is sensitive (catalog data), never
  anything about the visitor.
- **Ads.** Ads on a sensitive page (and in the search box when searches are sensitive) are still shown. But they are
  requested and tracked without identifiers, exactly as without consent: no uids, no session, `consent.gdpr` false.
- **Purchases.** The [feed](#what-the-feed-serves) leaves out the orders with a sensitive product, so the purchase
  never reaches IRIOS Media. Customers and the catalog are not affected.

### Good to know

- When something cannot be checked (an error, a product that is not in the catalog any more), it counts as
  sensitive.
- Marking a category later does not take back what was already sent.
- Custom events that you send with `window.IriosSfcc.track` on other pages are the storefront's responsibility.

## Page type

This section is for reference. It explains how the cartridge tells IRIOS Media what kind of page an ad is on, which
matters when an ad does not show.

Every ad request tells IRIOS Media the type of page it is shown on (`pageType`). The cartridge sets it by itself on
these pages:

| Page | `pageType` |
|---|---|
| Home (Home-Show) | `HOMEPAGE` |
| Search results (Search-Show with `q`, also inside a category) | `SEARCH`, with the search |
| Category listing (Search-Show with `cgid`) | `CATEGORY`, with the category path |
| Merchandising listing (Search-Show with a promotion, `pmid`, a price range or refinements such as a brand, and neither `q` nor `cgid`) | `MERCHANDISING` |
| Product (Product-Show) | `PRODUCT_DETAIL`, with its primary category (or the deepest one) |
| Cart and checkout | `CHECKOUT` |
| Order confirmation | `CONFIRMATION` |

Other pages (Page Designer, content) get the type that their Display placement sets.

A page without a type requests no ads. The same happens when a page lacks the category or the search that its type
requires. In IRIOS Media, the store must have those page types associated.

### Language

Every ad request (banners, videos and Sponsored Products) also tells IRIOS Media the storefront language, so it can
choose ads meant for it. You do not set it anywhere: the cartridge takes the locale of the request as language and
region, for example `es_ES` becomes `es-ES`. When the request is in the locale `default`, which has no language, it
takes the site's default locale (**Merchant Tools → Site Preferences → Locales**). If the region is not a usable one,
it sends the language alone (`es`). If there is no usable language at all, the page shows no ads rather than failing;
push notifications do not need it.

## Sponsored Products

This section explains how Sponsored Products appear on your storefront. To turn them on, you only need the settings
in [Sponsored Products settings](#sponsored-products-settings).

### In the search results

When at least one position is configured, the cartridge runs an auction with IRIOS Media in the browser on each
search page. It then puts the winning products in the results, at their positions.

Each ad is **the storefront's own product tile**. The cartridge asks SFRA for the tile (`Irios-Cards`, which renders
`Tile-Show`), so an ad looks exactly like a result. If the same product is already among the results, the organic one
is hidden, so it is not shown twice.

While the ads are on their way, the results wait for a moment so they don't jump (anti-flicker). The page always
shows the results, with or without ads, and at the latest after 1.5 s.

### In the search box

The suggestions panel of the search box gets **one** ad at the top (IRIOS page type `SEARCH_BAR`). The sponsored row
is a copy of a product suggestion, with the advertised product's link, image and name. The auction runs 250 ms after
the shopper stops typing, before they press the magnifier. Meanwhile the panel stays hidden, so it does not jump when
the ad arrives: for 600 ms at most, after which it shows with or without the ad.

### Labels, reporting and consent

Every ad carries its label ("Sponsored", or whatever the settings say) and the ⓘ button of «About this ad». Load,
viewability and click are reported to IRIOS Media. The "Add to cart" button of a tile is not counted as an ad click.

Ads are requested with or without consent. Without consent, they are contextual: no identifiers and no session.

## Display

This section explains where Display ads appear and how to place them by hand.

Each placement has a tag and, optionally, one of the automatic positions. These positions are the same in every
IRIOS Media integration (WooCommerce, Magento and Salesforce), and so are the names of their ad units in IRIOS Media:
each ad unit is named like its position, with `-mobile` at the end for the mobile one. So when you ask IRIOS Media for
the ad units, or see them in its panel, you know at once which position each one is for.

| Position | Where it goes | Ad unit in IRIOS Media |
|---|---|---|
| Category: top | Category page, right above the product listing | `plp-top` (`plp-top-mobile`) |
| Category: in grid | Category page, inside the listing, after the Nth product (*Grid: after product*) | `plp-in-grid` (`plp-in-grid-mobile`) |
| Category: bottom | Category page, below the listing and its pagination | `plp-bottom` (`plp-bottom-mobile`) |
| Category: sidebar | Category page, at the end of the sidebar, below the filters. Desktop only | `plp-sidebar` |
| Product: description | Product page, before the description | `pdp-main` (`pdp-main-mobile`) |
| Product: related | Product page, before the related products | `pdp-secondary` (`pdp-secondary-mobile`) |
| Manual only | Wherever you put the Page Designer component or the `Irios-Display` include | `home-main` and `home-secondary` on the home page (with `-mobile`), or any name you agree with IRIOS Media |

**The home page is always placed by hand.** Every home page is different (a big photo, a carousel, a block of text
first), so there is no automatic position that would suit every store: you decide where its banners go. The usual
ones are `home-main`, near the top (for example right below the main photo), and `home-secondary`, further down.

For example, a store that wants a banner right below the main photo of its home page, on every device:

1. In Merchant Tools → IRIOS Media → Display, add two rows with the position *Manual only*: one on Desktop with the
   tag `home-main` and the ID and auth of the `home-main` ad unit, and one on Mobile with the tag `home-main-mobile`
   and those of the `home-main-mobile` ad unit.
2. In Page Designer, open the home page and add two **IRIOS Display** components right below the main photo, one with
   the tag `home-main` and one with `home-main-mobile`. Leave *Page type* empty if the home page is SFRA's own
   (Home-Show); write `HOMEPAGE` if the home page is a Page Designer page. With a template instead, add two includes
   in the same spot.

Each one only shows on its device, so a computer sees the `home-main` banner and a phone the `home-main-mobile` one.
Any other spot with a banner for each device works the same way.

The *Category: …* positions are only placed on category pages, and the
*Product: …* ones only on product pages. The ads take the full width of the page and are centred. If the page does
not have the part a position needs (for example, a product without related products), that ad is simply not shown.
All the placements of a page go in **a single auction**.

### Placing a Display ad by hand

A placement without a position is placed by hand. You can do it in two ways:

- In a template: `<isinclude url="${URLUtils.url('Irios-Display', 'tag', 'brands')}" />`.
- In Page Designer, with the **IRIOS Display** component, where the merchant picks the tag. See
  [Page Designer](#6-page-designer).

On a page the cartridge does not classify (a landing, a brand page), give the banner its IRIOS page type, or no ad is
requested there. `MERCHANDISING` is the usual one. In Page Designer it is the component's *Page type*; in a template,
add the `pageType` parameter:
`<isinclude url="${URLUtils.url('Irios-Display', 'tag', 'brands', 'pageType', 'MERCHANDISING')}" />`. Accepted
values: `HOMEPAGE`, `SEARCH`, `CATEGORY`, `PRODUCT_DETAIL`, `MERCHANDISING`, `CHECKOUT` and `CONFIRMATION`.

**No ads are requested** on a page without a page type, or without what that type requires: the search of a search
page, or the category of a category or product page. This is the same rule as in every IRIOS Media integration.

## Stores with their own theme

To place the ads, the cartridge has to find certain parts of your pages: the
product grid, each product in it, the bar with sorting and pagination, the category sidebar, the product description, the related products and the search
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
  description* and *Product: related*). The home page needs none: it is placed by hand.

To find a selector, open the page in your browser, right-click the part and choose *Inspect*. Look for a class or an
id that only that part has, for example `.my-results-grid`. You can check it in the browser console with
`document.querySelectorAll('.my-results-grid')`: it should find exactly that part (for *Product in the grid*, one
per product).

### Option 2: place the Display ads by hand

Display ads don't need the automatic positions. Set the placement's position to **Manual only** and put it where you
want with the **IRIOS Display** component of Page Designer, or with `Irios-Display` in a template (see
[Page Designer](#6-page-designer) and [Display](#display)). Then the last five selectors above are not needed.

This doesn't work for Sponsored Products: they have to go inside the results and the suggestions, so for them
option 1 is the only one.

### One requirement for any theme

The cartridge adds its configuration and its JavaScript through SFRA's template hooks `app.template.htmlHead` and
`app.template.afterFooter`, which SFRA calls from `common/layout/page.isml`. If your theme has its own page layout,
it must keep calling those two hooks; otherwise IRIOS Media doesn't reach the page at all.

## Version and updates

This section is for when a new version of the cartridges is released.

### How you learn about a new version

Merchant Tools → IRIOS Media shows the installed version under the title of every page. While those pages are open,
the browser asks GitHub for the latest release. It does this at most once every 12 hours, and it sends nothing about
the store: no referrer, no cookies. When the latest release is newer, the page shows a notice with a link to its
release notes. You can turn this off in *General → Updates → Tell me about new versions*.

### How to update

B2C Commerce does not update cartridges by itself, so you update them by hand:

1. Read the release's CHANGELOG section. It says whether the metadata changed or anything must be set up.
2. Upload the new cartridges as in [Upload](#1-upload). There are two ways:
   - **Option 1, the safe way: a new code version.** Put all the cartridges of the instance in it (yours, SFRA's
     and the new `int_irios` and `bm_irios`), and activate it in Administration → Site Development → Code
     Deployment. To undo the update, activate the previous code version again.
   - **Option 2: upload over the active version.** The update takes effect at once, and you can only undo it by
     uploading the previous release.
3. If the CHANGELOG says so, import the metadata again ([Metadata](#2-metadata)). The stored settings are kept.
4. Check the version under the title of Merchant Tools → IRIOS Media, and check the storefront as in
   [Verification](#verification-and-troubleshooting).

Versions follow [semantic versioning](https://semver.org):

- a patch version only fixes;
- a minor version adds without breaking;
- a major version may need changes in the store, and its CHANGELOG says which.

## Verification and troubleshooting

Use this section after the setup, and whenever something does not show as you expect.

Check the storefront in a browser. A private window is best, because it starts with no consent and no stored state.

| What | How to check |
|---|---|
| The cartridge is on | The page source has a `<script id="irios-config">` with the site's configuration (`consentMode`, the page type, `push`…). If it is missing, one of these is the cause: the integration is not enabled, the domain or the Store ID is empty, `int_irios` is not in the site's cartridge path, or the theme does not call SFRA's template hooks |
| Consent | Before the shopper accepts, no request to the IRIOS Media domain loads the tracker. After accepting SFRA's dialog (mode `sfra`), or after calling `window.IriosSfcc.setConsent(true)` (mode `external`), the tracker loads on the same page. `Irios-Context` (requested by the page; see the network tab) answers `{"consent": true, …}` |
| Events | With consent, the network tab shows the requests to the IRIOS Media domain for `page-view` and for the event of the page (search, category, product, cart). They are not sent on [sensitive](#sensitive-categories) pages |
| Sponsored Products | Search for a term that an active IRIOS Media campaign targets. The ads appear at their positions, with the Sponsored label and the ⓘ button |
| Display | Open a category or product page with a placement of that position, or a page with the IRIOS Display component. The banner shows in its place, on the device it is set for |
| Push | The service worker path answers JavaScript with no redirect, and the configuration has `push.serviceWorker`. With consent, the browser prompt appears after a purchase or after the number of pages set |
| Orders | An order placed with consent has *IRIOS Media uid* in its attributes (Merchant Tools → Ordering → Orders → the order → Attributes) |

### Common problems

- **No Sponsored Products.**
  - IRIOS Media must have active campaigns for the store whose keywords match the search, and the products must be
    in the synced catalog.
  - A position beyond the results shown goes at the end of the grid.
  - Sponsored Products appear only on search results and in the search box, not on category listings.
- **A Display placement does not show.**
  - *Category: …* positions only appear on category pages, and *Product: …* positions only on product pages. The
    home page has no automatic position: place its banners by hand (see [Display](#display)).
  - *Category: sidebar* only appears on desktop.
  - Check the placement's device.
  - A page without a page type requests no ads. For example, a content page whose component has no *Page type*.
  - The store in IRIOS Media must have that page type associated.
  - The ad unit needs an active campaign.
- **The push prompt does not appear.**
  - Check the alias and the path you sent to IRIOS Media (see [Push notifications](#7-push-notifications)).
  - Check consent.
  - Check that the browser has not blocked notifications for the site.
  - The prompt is shown once per visit and, if the shopper said no, not again until *Ask again after (days)*. To test
    again, clear `irios_push_asked` from localStorage and from the session storage of the site, or use a new private
    window.
- **Orders or customers do not reach IRIOS Media.**
  - The API client may lack the scope `c_irios_feed`.
  - The feed may not be registered: the code version is not active, or `int_irios` is not in the site's path. Look
    in Log Center → `CustomApiRegistry`.
  - Customers only appear after they place an order having said yes, and orders only once they are confirmed and
    paid.
- **Nothing is tracked in `sfra` mode.** SFRA's tracking consent dialog is not shown on the site, so nobody consents.
  Check that the content asset `tracking_hint` exists and is online.

### Caching

The storefront configuration is part of the page HTML. It holds the settings and the page context, never visitor
data. Because of this, pages in B2C Commerce's page cache keep the previous settings until they expire.

To see a change at once, invalidate the cache: Administration → Sites → Manage Sites → the site → *Cache* tab →
invalidate the page cache. You only need this when *Enable Page Caching* is checked there.

Consent and the shopper's identifiers are never cached: they come from `Irios-Context` on every page.

### Logs

The cartridge writes to the custom log category **`irios`** (files `custom-irios-*.log`, and
`customerror`/`customwarn`). It logs:

- invalid settings;
- why push is off;
- an IRIOS uid that could not be kept on an order;
- a feed failure;
- each settings save (at info level).

You can read the logs in the Log Center, or in Administration → Site Development → Development Setup → Log Files.

To see the info messages:

1. Go to Administration → Operations → Custom Log Settings → *Custom Log Filters*.
2. Enter the Log Category `irios` (without the `custom.` prefix), choose the Log Level INFO, and click *Add*.
3. Under *Log Files*, also tick INFO.
4. Click *Save*.

## Development

This section is for developers who change the cartridges themselves. You don't need it to install them.

```bash
npm install
npm test   # mocha (cartridge scripts and controllers, dw.* stubbed) + vitest (storefront JS in jsdom)
```

The storefront JavaScript (`cartridges/int_irios/cartridge/static/default/js/irios.js`) is plain ES5, with no build
step.

### Releasing

1. Set the version (x.y.z) in `package.json` and in `cartridges/bm_irios/cartridge/scripts/irios/version.js`. Rename
   the CHANGELOG's *Unreleased* section to it (`## x.y.z - YYYY-MM-DD`). `npm test` checks that they match.
2. Commit, then run `git tag x.y.z && git push origin main x.y.z`. The *Release* workflow then:
   - runs the tests;
   - builds the zip with `bin/package.sh`;
   - publishes the GitHub release with the zip, and with the CHANGELOG section as its notes. If there is no
     section, there is no release.

The Business Manager notice compares the installed version with the tag of the latest release.

To build the same zip locally, run `bin/package.sh` on its own. The zip goes to `dist/`.

### Sandbox

The cartridges are tested on a B2C Commerce sandbox with SFRA 8 (RefArch).

- To upload, use `dw.json` and `bin/upload.sh [metadata]`; see [Upload](#1-upload).
- Then, in Business Manager, follow the steps of the [Setup checklist](#setup-checklist).
- `e2e/run.sh [site]` runs the end-to-end tests with Playwright (in Docker) against the sandbox's storefront, with
  an IRIOS Media simulator (`e2e/irios-stub.js`). It covers page types and events while browsing, the product and its
  variant, add to cart, the cart and checkout (no payment, no order).
  - The site needs IRIOS Media enabled, with the domain `shop.irios.test` and consent "always".
  - The tests run on the storefront's own host (`….my.commercecloud…`), because that is where the sandbox redirects
    its SEO URLs.
- `E2E_SPEC=consent-sfra.spec.mjs e2e/run.sh` tests the "sfra" consent mode, with the site set to Consent = SFRA
  tracking consent. It checks that nothing is sent before the shopper answers SFRA's tracking consent dialog or after
  "No", and that after "Yes" the tracker starts on the same page and the events go out.

## License

[GPL-2.0-or-later](LICENSE).
