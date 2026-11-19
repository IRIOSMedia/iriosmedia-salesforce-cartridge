'use strict';

/**
 * Puts the IRIOS Media page context in res.viewData.irios and the page's events in res.viewData.iriosEvents (read by
 * the afterFooter hook), only when the integration is configured: otherwise the page stays exactly as without the
 * cartridge. Events of cached pages may only carry catalog data (product-view, category-view, search), never the
 * visitor's.
 *
 * Sensitive categories (sensitive.js): the events that carry products keep only the products that are not sensitive
 * (none left: the event is not sent), and a sensitive page sends no other event.
 */

var settings = require('*/cartridge/scripts/irios/settings');
var sensitive = require('*/cartridge/scripts/irios/sensitive');

/**
 * The events that may be sent.
 * @param {Array} events - events (null entries are skipped)
 * @param {boolean} sensitivePage - the page is sensitive
 * @returns {Array} events
 */
function allowed(events, sensitivePage) {
    return (events || []).filter(Boolean).map(function (event) {
        if (Array.isArray(event.products)) {
            return sensitive.withoutSensitive(event);
        }
        return sensitivePage ? null : event;
    }).filter(Boolean);
}

/**
 * @param {Object} res - SFRA response
 * @param {Object} page - pageContext.context(...)
 * @param {Array} [events] - events of the page (null entries are skipped)
 */
function setPage(res, page, events) {
    if (!settings.load().configured) {
        return;
    }
    res.setViewData({ irios: page, iriosEvents: allowed(events, !!(page && page.sensitive)) });
}

/**
 * Events of an AJAX answer (cart changes): added to its JSON as iriosEvents, read by the storefront JS. They carry
 * products, which are checked one by one.
 * @param {Object} res - SFRA response
 * @param {Array} events - events (null entries are skipped)
 */
function addEvents(res, events) {
    if (!settings.load().configured) {
        return;
    }
    var list = allowed(events, false);
    if (list.length) {
        res.setViewData({ iriosEvents: list });
    }
}

module.exports = { setPage: setPage, addEvents: addEvents };
