'use strict';

/**
 * The tables of the Business Manager pages "IRIOS Media → Sponsored Products" and "IRIOS Media → Display" and the site
 * preferences behind them: iriosSponsoredSlots (Sponsored Products positions) and iriosDisplay (Display placements),
 * the same JSON lists the storefront cartridge reads. Rows are validated with the storefront's own rules (int_irios
 * settingsCore), so what the pages save is exactly what the storefront accepts. Pure (no dw.* APIs) so it can be
 * tested outside Salesforce.
 */

var core = require('*/cartridge/scripts/irios/settingsCore');

/**
 * Display positions: the common catalog of every IRIOS Media integration. The ad unit of each one is named in IRIOS
 * Media like the position (adUnit), with "-mobile" for the mobile one; the page suggests it as the tag. The home page
 * has no automatic position: every home page is different, so its placements (home-main, home-secondary) are Manual
 * only, placed with the "IRIOS Banner" Page Designer component or the Irios-Banner include where the merchant wants.
 */
var POSITIONS = [
    { value: '', label: 'Manual only', adUnit: '' },
    { value: 'category_before_products', label: 'Category: top', adUnit: 'plp-top' },
    { value: 'category_in_grid', label: 'Category: in grid', adUnit: 'plp-in-grid' },
    { value: 'category_after_products', label: 'Category: bottom', adUnit: 'plp-bottom' },
    { value: 'category_sidebar', label: 'Category: sidebar', adUnit: 'plp-sidebar' },
    { value: 'product_before_description', label: 'Product: description', adUnit: 'pdp-main' },
    { value: 'product_before_related', label: 'Product: related', adUnit: 'pdp-secondary' }
].map(function (position) {
    // What the select shows: the position and, for an automatic one, the name of its ad unit in IRIOS Media
    position.text = position.adUnit ? position.label + ' (' + position.adUnit + ')' : position.label;
    return position;
});
var FORMATS = [{ value: 'image', label: 'Image' }, { value: 'video', label: 'Video' }];
var DEVICES = [{ value: 'all', label: 'All' }, { value: 'desktop', label: 'Desktop' }, { value: 'mobile', label: 'Mobile' }];

function text(value) {
    return value === null || value === undefined ? '' : String(value).trim();
}

/** A stored JSON list, or [] (with a warning) when it is not one. */
function parseList(value, name, warnings) {
    var raw = text(value);
    if (!raw) {
        return [];
    }
    try {
        var rows = JSON.parse(raw);
        if (Array.isArray(rows)) {
            return rows;
        }
    } catch (e) {
        // reported below
    }
    warnings.push(name + ': the stored value is not a JSON list and is shown empty; saving replaces it');
    return [];
}

function sponsoredRow(row) {
    return { position: text(row && row.position), id: text(row && row.id), auth: text(row && row.auth) };
}

function displayRow(row) {
    return {
        tag: text(row && row.tag),
        format: text(row && row.format) || 'image',
        device: text(row && row.device) || 'all',
        id: text(row && row.id),
        auth: text(row && row.auth),
        position: text(row && row.position)
    };
}

/**
 * What the site has stored, as table rows (strings, as typed), including rows the storefront would drop: the page
 * shows them so they can be fixed.
 * @param {string} sponsoredJson - iriosSponsoredSlots
 * @param {string} displayJson - iriosDisplay
 * @returns {{sponsored: Array, display: Array, warnings: string[]}} rows and warnings
 */
function fromPreferences(sponsoredJson, displayJson) {
    var warnings = [];
    return {
        sponsored: parseList(sponsoredJson, 'Search results positions', warnings).map(sponsoredRow),
        display: parseList(displayJson, 'Placements', warnings).map(displayRow),
        warnings: warnings
    };
}

/**
 * Table rows from the submitted form: one value per row in each column (same order).
 * @param {function(string): string[]} values - all the values of a request parameter
 * @returns {{sponsored: Array, display: Array}} rows
 */
function fromRequest(values) {
    function rows(columns, make) {
        var lists = {};
        var count = 0;
        columns.forEach(function (column) {
            lists[column.field] = values(column.param) || [];
            count = Math.max(count, lists[column.field].length);
        });
        var result = [];
        for (var i = 0; i < count; i += 1) {
            var row = {};
            columns.forEach(function (column) { row[column.field] = lists[column.field][i]; });
            result.push(make(row));
        }
        return result;
    }
    return {
        sponsored: rows([
            { field: 'position', param: 'sponsoredPosition' },
            { field: 'id', param: 'sponsoredId' },
            { field: 'auth', param: 'sponsoredAuth' }
        ], sponsoredRow),
        display: rows([
            { field: 'tag', param: 'displayTag' },
            { field: 'format', param: 'displayFormat' },
            { field: 'device', param: 'displayDevice' },
            { field: 'id', param: 'displayId' },
            { field: 'auth', param: 'displayAuth' },
            { field: 'position', param: 'displayPosition' }
        ], displayRow)
    };
}

/**
 * Validates the tables with the storefront's rules. Empty rows are ignored. With any error nothing is saved, so a
 * mistake never silently drops an ad.
 * @param {{sponsored: Array, display: Array}} tables - rows (fromRequest)
 * @returns {{errors: string[], sponsoredJson: string, displayJson: string}} what to store when there are no errors
 */
function validate(tables) {
    var sponsoredErrors = [];
    var displayErrors = [];
    var slots = core.sponsoredSlots(tables.sponsored, sponsoredErrors);
    var placements = core.display(tables.display, displayErrors, true);
    var errors = sponsoredErrors.map(function (e) { return 'Sponsored Products: ' + e; })
        .concat(displayErrors.map(function (e) { return 'Display: ' + e; }));
    return {
        errors: errors,
        sponsoredJson: slots.length ? JSON.stringify(slots.map(function (s) {
            return { position: s.position, id: s.id, auth: s.auth };
        })) : '',
        displayJson: placements.length ? JSON.stringify(placements.map(function (p) {
            return { tag: p.tag, format: p.format, device: p.device, id: p.id, auth: p.auth, position: p.position };
        })) : ''
    };
}

module.exports = {
    POSITIONS: POSITIONS,
    FORMATS: FORMATS,
    DEVICES: DEVICES,
    fromPreferences: fromPreferences,
    fromRequest: fromRequest,
    validate: validate
};
