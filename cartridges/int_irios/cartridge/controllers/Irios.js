'use strict';

/**
 * IRIOS Media endpoints of the storefront JS.
 *
 * Irios-Context: what the cached pages cannot carry because it depends on the visitor: whether there is consent and,
 * with it, the uids of the logged-in shopper. Never cached (no cache middleware) and only JSON.
 *
 * Irios-Cards: the storefront's own product tiles for the winners of a Sponsored Products auction, so an ad looks
 * exactly like a result of this storefront.
 *
 * Irios-ServiceWorker: the service worker of the push notifications, at the storefront path of its pipeline alias.
 */

var server = require('server');
var settings = require('*/cartridge/scripts/irios/settings');
var consent = require('*/cartridge/scripts/irios/consent');
var identity = require('*/cartridge/scripts/irios/identity');

/** Ads of one page: more ids than this is not a storefront asking for its tiles. */
var MAX_CARDS = 20;

/** IRIOS page types a banner may be given on a page the cartridge does not classify. */
var PAGE_TYPES = ['HOMEPAGE', 'SEARCH', 'CATEGORY', 'PRODUCT_DETAIL', 'MERCHANDISING', 'CHECKOUT', 'CONFIRMATION'];

server.get('Context', function (req, res, next) {
    var config = settings.load();
    if (!config.configured) {
        res.setStatusCode(404);
        res.json({});
        return next();
    }
    var granted = consent.granted(req, config);
    res.json({
        consent: granted,
        uids: granted ? identity.uids(req.currentCustomer && req.currentCustomer.raw) : []
    });
    return next();
});

/** The tiles of the advertised products, each one in a <div data-irios-card="<id>"> that the storefront JS reads. */
server.get('Cards', function (req, res, next) {
    var config = settings.load();
    var ids = String(req.querystring.ids || '').split(',')
        .map(function (id) { return id.trim(); })
        .filter(function (id) { return id !== ''; })
        .slice(0, MAX_CARDS);
    if (!config.configured || !config.sponsoredEnabled || !ids.length) {
        res.setStatusCode(404);
        res.json({});
        return next();
    }
    res.render('irios/cards', { productIds: ids });
    return next();
});

/**
 * An empty Display slot for a template or a Page Designer component:
 * <isinclude url="${URLUtils.url('Irios-Display', 'tag', 'brands')}" />. The storefront JS completes it with the ad
 * unit of that tag and puts it in the auction of the page. `pageType` gives the IRIOS page type to a page the
 * cartridge does not classify (a landing, a brand page): MERCHANDISING is the usual one.
 */
server.get('Display', function (req, res, next) {
    var config = settings.load();
    var tag = String(req.querystring.tag || '').toLowerCase();
    var known = config.display.some(function (placement) {
        return placement.tag === tag;
    });
    if (!config.configured || !known) {
        res.setStatusCode(404);
        res.json({});
        return next();
    }
    res.render('irios/display', {
        iriosTag: tag,
        // Only a page type of the IRIOS catalog, never free text from the URL
        iriosPageType: PAGE_TYPES.indexOf(String(req.querystring.pageType || '')) === -1 ? '' : req.querystring.pageType
    });
    return next();
});

/**
 * The service worker of the push notifications. A service worker only controls the pages below the directory of its
 * URL, so the merchant gives this route the pipeline alias `irios-sw`: /s/<SiteID>/irios-sw (or /irios-sw with a
 * hostname alias), with no redirect. No headers: B2C Commerce rejects Service-Worker-Allowed (a 500).
 */
server.get('ServiceWorker', function (req, res, next) {
    var config = settings.load();
    if (!config.configured || !config.push) {
        res.setStatusCode(404);
        res.json({});
        return next();
    }
    var Site = require('dw/system/Site');
    res.setContentType('application/javascript; charset=UTF-8');
    res.print(require('*/cartridge/scripts/irios/serviceWorker').source(Site.getCurrent().getName()));
    return next();
});

module.exports = server.exports();
