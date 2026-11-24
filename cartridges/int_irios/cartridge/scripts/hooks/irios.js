'use strict';

/**
 * SFRA template hooks of IRIOS Media. Without the integration configured they print nothing, and the storefront is
 * exactly as it is without the cartridge.
 *
 * - app.template.htmlHead: the preconnect to the IRIOS script domain and the early request for the visitor's
 *   consent and uids (irios/head), and the anti-flicker of the search results (they wait for the ads, never more
 *   than a moment).
 * - app.template.afterFooter: the configuration (site settings and page context, no visitor data) and the
 *   storefront JS.
 */

var PRIVACY_PAGE = 'privacy-policy';

/**
 * The storefront JS, in the order it is loaded: the base first (it publishes what the rest use), then the label and
 * «About this ad», and then each feature.
 */
var SCRIPTS = ['irios.js', 'irios-ad-info.js', 'irios-ads.js', 'irios-display.js', 'irios-push.js'];

/**
 * The <head> of every page: the preconnect and the early request for the visitor's context (irios/head). On a search,
 * it also hides the results until the ads arrive, so a sponsored product does not jump in after the shopper has
 * started reading. The storefront JS always reveals them, and at most after 1.5 s.
 *
 * @param {Object} pdict - view data of the page
 */
function htmlHead(pdict) {
    var settings = require('*/cartridge/scripts/irios/settings').load();
    if (!settings.configured) {
        return;
    }
    require('dw/template/ISML').renderTemplate('irios/head', {
        iriosOrigin: 'https://' + settings.jsDomain,
        iriosContextUrl: require('dw/web/URLUtils').url('Irios-Context').toString()
    });
    var page = pdict && pdict.irios;
    if (!settings.sponsoredEnabled || !page || page.pageType !== 'SEARCH') {
        return;
    }
    var selectors = require('*/cartridge/scripts/irios/selectors').build(settings.selectorsRaw);
    // A selector cannot carry anything that closes the <style> or starts something else
    var grid = String(selectors.grid).replace(/[{}<>;"]/g, '').trim();
    if (!grid) {
        return;
    }
    require('dw/template/ISML').renderTemplate('irios/antiFlicker', { iriosGrid: grid });
}

/**
 * The URL of the push service worker, or null when it cannot control the storefront. A service worker only controls
 * the pages below the directory of its URL: with the pipeline alias `irios-sw` it is /s/<SiteID>/irios-sw (or /irios-sw
 * with a hostname alias); without it, /on/demandware.store/…/Irios-ServiceWorker, which covers no storefront page. Then
 * push is left out of the page and the reason is logged.
 * @param {string} url - URLUtils.url('Irios-ServiceWorker')
 * @returns {string|null} the URL
 */
function serviceWorkerUrl(url) {
    if (url.indexOf('/on/demandware.') === -1) {
        // Only the path: B2C adds the locale (?lang=…), and the IRIOS loader registers the path set on the store; two
        // script URLs for the same scope would keep replacing each other
        return url.split('?')[0];
    }
    require('dw/system/Logger').getLogger('irios', 'irios').warn('IRIOS Media push notifications are off on the storefront: '
        + 'add the pipeline alias "irios-sw" for Irios-ServiceWorker (Merchant Tools > SEO > URL Rules > Pipeline URLs), '
        + 'the service worker at {0} cannot control the storefront pages', url);
    return null;
}

/**
 * app.template.afterFooter (SFRA calls it at the end of every page, see common/layout/page.isml): prints the IRIOS
 * Media configuration and loads the storefront JS.
 *
 * @param {Object} pdict - view data of the page (pdict.irios: page context, pdict.iriosEvents: its events; both set
 *     by the controllers)
 */
function afterFooter(pdict) {
    var settings = require('*/cartridge/scripts/irios/settings').load();
    if (!settings.configured) {
        return;
    }
    var URLUtils = require('dw/web/URLUtils');
    var ISML = require('dw/template/ISML');
    var storefrontConfig = require('*/cartridge/scripts/irios/storefrontConfig');
    var selectors = require('*/cartridge/scripts/irios/selectors');
    var adInfo = require('*/cartridge/scripts/irios/adInfo');
    var urls = {
        context: URLUtils.url('Irios-Context').toString(),
        revoke: URLUtils.url('Irios-Revoke').toString(),
        cards: settings.sponsoredEnabled ? URLUtils.url('Irios-Cards').toString() : null
    };
    var extras = {
        selectors: selectors.build(settings.selectorsRaw),
        adInfo: adInfo.build(URLUtils.url('Page-Show', 'cid', PRIVACY_PAGE).toString()),
        serviceWorker: settings.push ? serviceWorkerUrl(URLUtils.url('Irios-ServiceWorker').toString()) : null,
        // For a request in the locale `default`, which has no language: the site's default locale
        defaultLocale: require('dw/system/Site').getCurrent().getDefaultLocale()
    };
    var config = storefrontConfig.build(settings, pdict && pdict.irios, pdict && pdict.iriosEvents, urls,
        request.locale, extras); // eslint-disable-line no-undef
    ISML.renderTemplate('irios/footer', {
        iriosJson: storefrontConfig.toJson(config),
        iriosScripts: SCRIPTS.map(function (name) {
            return URLUtils.staticURL('/js/' + name).toString();
        })
    });
}

module.exports = { htmlHead: htmlHead, afterFooter: afterFooter, SCRIPTS: SCRIPTS };
