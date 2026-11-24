'use strict';

/**
 * Configuration of the storefront JS (static/default/js/irios.js), printed in every page by the afterFooter hook.
 * It only has site settings and the page context, never anything of the visitor: SFRA caches whole pages, so what
 * depends on the visitor (consent, uids) comes from Irios-Context.
 */

/**
 * Language of every banner, video and Sponsored Products auction, in the format irios-loader.js requires (es or
 * es-ES): the first usable of the given Salesforce locales (the request's, then the site's default). Each one as
 * language and region (es_ES → es-ES) or, if the region cannot be used, the language alone (es_419 → es). The
 * locale `default` has no language, so the next one is tried. Null if none has a language: the storefront then
 * skips the auction instead of having the loader reject it.
 * @param {...string} locales - Salesforce locale ids, in order of preference
 * @returns {string|null} language tag
 */
function language() {
    var format = /^[a-z]{2,3}(-[A-Z]{2,3})?$/;
    for (var i = 0; i < arguments.length; i += 1) {
        var parts = String(arguments[i] || '').trim().split(/[_-]/);
        var lang = parts[0].toLowerCase();
        var tag = lang + (parts[1] ? '-' + parts[1].toUpperCase() : '');
        if (format.test(tag)) {
            return tag;
        }
        if (format.test(lang)) {
            return lang;
        }
    }
    return null;
}

/**
 * The page's events as a plain array. Set by a controller as a JavaScript array, they reach the afterFooter hook
 * through the pdict, where B2C Commerce may hand them over as a Java list or an array-like object.
 * @param {*} events - res.viewData.iriosEvents as read from the pdict
 * @returns {Array} events
 */
function plainEvents(events) {
    if (!events) {
        return [];
    }
    var list = events;
    if (!Array.isArray(list) && typeof list.toArray === 'function') {
        list = list.toArray();
    }
    var out = [];
    var length = Number(list.length);
    for (var i = 0; i < (isNaN(length) ? 0 : length); i += 1) {
        var e = typeof list.get === 'function' && list[i] === undefined ? list.get(i) : list[i];
        if (e && e.id) {
            out.push(JSON.parse(JSON.stringify(e)));
        }
    }
    return out;
}

/**
 * @param {Object} settings - validated settings
 * @param {Object|undefined} page - res.viewData.irios (pageContext.context); undefined on pages the cartridge does
 *     not classify
 * @param {Array|undefined} events - res.viewData.iriosEvents: events of the page (catalog data only on cached pages)
 * @param {Object} urls - {context, cards}
 * @param {Object} extras - {selectors, adInfo, serviceWorker, defaultLocale}: what only the server knows (the
 *     storefront's selectors, the texts of «About this ad», the URL of the push service worker, null when it cannot
 *     control the storefront: then push is left out, and the site's default locale, for a request locale `default`)
 * @param {string} locale - request locale id
 * @returns {Object} configuration
 */
function build(settings, page, events, urls, locale, extras) {
    var more = extras || {};
    var push = null;
    if (settings.push && more.serviceWorker) {
        // The store in IRIOS Media must have this path as its service worker. No scope: the browser uses its directory, as the
        // IRIOS loader registers it
        push = JSON.parse(JSON.stringify(settings.push));
        push.serviceWorker = more.serviceWorker;
    }
    return {
        jsDomain: settings.jsDomain,
        storeId: settings.storeId,
        consentMode: settings.consentMode,
        consentCookie: 'irios_consent',
        // Every auction's language: the request locale, else the site's default (never `default` itself)
        language: language(locale, more.defaultLocale),
        page: page || { pageType: '' },
        // "Treat all searches as sensitive": the search box of any page asks for its ads without identifiers too
        sensitiveSearch: settings.sensitiveSearch === true,
        events: plainEvents(events),
        sponsored: settings.sponsoredEnabled ? {
            units: settings.sponsoredUnits,
            label: settings.sponsoredLabel,
            keepSingleResult: settings.keepSingleResult
        } : null,
        display: settings.displayEnabled ? settings.display : [],
        displayInGridAfter: settings.displayInGridAfter,
        push: push,
        // Where each thing is in this storefront's HTML (selectors.js) and the texts of «About this ad»
        selectors: more.selectors || null,
        adInfo: settings.sponsoredEnabled || settings.displayEnabled ? more.adInfo || null : null,
        urls: urls
    };
}

/**
 * JSON for a <script type="application/json"> block: "<" escaped so the content cannot close the tag.
 * @param {Object} config - configuration
 * @returns {string} JSON
 */
function toJson(config) {
    return JSON.stringify(config).replace(/</g, '\\u003c');
}

module.exports = { build: build, language: language, toJson: toJson, plainEvents: plainEvents };
