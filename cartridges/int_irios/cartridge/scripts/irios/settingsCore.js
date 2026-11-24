'use strict';

/**
 * Validation of the IRIOS Media site preferences. Pure (no dw.* APIs) so it can be tested outside Salesforce.
 * Same rules as the IRIOS Media plugin for WooCommerce: Business Manager does not validate the JSON preferences, so an
 * invalid row is dropped (and reported in `errors`, which settings.js logs) instead of breaking the storefront.
 */

var CONSENT_MODES = ['sfra', 'external', 'always'];
/** Common catalog of automatic positions of every IRIOS Media integration ('': placed by hand only) */
var DISPLAY_POSITIONS = ['', 'category_before_products', 'category_in_grid', 'category_after_products',
    'category_sidebar', 'product_before_description', 'product_before_related'];
/**
 * Home page positions of earlier versions. The home page is now always placed by hand (every home page is different),
 * so a row saved with one of them is read as Manual only and keeps working by its tag.
 */
var FORMER_HOME_POSITIONS = ['home_main', 'home_secondary'];
/** Device of a Display placement: the same spot can have one row per device (desktop from 768 px) */
var DISPLAY_DEVICES = ['all', 'desktop', 'mobile'];
var MAX_SLOTS = 50;

function trim(value) {
    return value === null || value === undefined ? '' : String(value).trim();
}

function isPositiveInt(value) {
    return /^[1-9][0-9]{0,9}$/.test(trim(value));
}

/** Domain without scheme or path (`example.iriosmedia.online`); '' if invalid. */
function normalizeDomain(value) {
    var domain = trim(value).toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    return /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain) ? domain : '';
}

function parseRows(value, name, errors) {
    var text = trim(value);
    if (!text) {
        return [];
    }
    try {
        var rows = JSON.parse(text);
        if (Array.isArray(rows)) {
            return rows;
        }
    } catch (e) {
        // reported below
    }
    errors.push(name + ': not a JSON list');
    return [];
}

/**
 * Sponsored Products slots: unique position 1…50, numeric ad unit id and its auth. Sorted by position.
 * @param {Array} rows - [{position, id, auth}]
 * @param {string[]} errors - collects the reason of each dropped row
 * @returns {Array} [{position, id, auth}]
 */
function sponsoredSlots(rows, errors) {
    var byPosition = {};
    rows.forEach(function (row) {
        var position = trim(row && row.position);
        var id = trim(row && row.id);
        var auth = trim(row && row.auth);
        if (!position && !id && !auth) {
            return;
        }
        if (!isPositiveInt(position) || Number(position) > MAX_SLOTS) {
            errors.push('Invalid position "' + position + '": a number from 1 to ' + MAX_SLOTS);
        } else if (byPosition[position]) {
            errors.push('Duplicate position ' + Number(position));
        } else if (!isPositiveInt(id) || !auth) {
            errors.push('Position ' + Number(position) + ': the numeric ad unit id or its auth is missing');
        } else {
            byPosition[position] = { position: Number(position), id: Number(id), auth: auth };
        }
    });
    return Object.keys(byPosition).map(function (k) { return byPosition[k]; })
        .sort(function (a, b) { return a.position - b.position; });
}

/**
 * Slots grouped by ad unit, for the auction: each ad unit requests as many ads as it has positions.
 * @param {Array} slots - output of sponsoredSlots
 * @returns {Array} [{adUnit, auth, positions}]
 */
function sponsoredUnits(slots) {
    var units = [];
    var byId = {};
    slots.forEach(function (slot) {
        if (!byId[slot.id]) {
            byId[slot.id] = { adUnit: slot.id, auth: slot.auth, positions: [] };
            units.push(byId[slot.id]);
        }
        byId[slot.id].positions.push(slot.position);
    });
    return units;
}

/** Format of a Display placement and the IRIOS ad unit type that tells the IRIOS loader how to render it. */
var DISPLAY_FORMATS = { image: 'banner', video: 'video' };

/**
 * Display placements (image or video): unique tag (a-z, 0-9, - and _, up to 40), format (the format of the ad unit in
 * IRIOS Media; image when missing), device (all when missing), numeric ad unit id and auth, optional automatic
 * position from the common catalog. The category sidebar is a desktop-only spot (on phones it is the filter panel,
 * hidden until opened): a sidebar row is for desktop. When saving (strict) any other device is an error; a stored row
 * for all devices, saved before this rule, is read as desktop.
 * @param {Array} rows - [{tag, format, device, id, auth, position}]
 * @param {string[]} errors - collects the reason of each dropped row
 * @param {boolean} [strict] - validating what is about to be saved
 * @returns {Array} [{tag, format, type, device, id, auth, position}]
 */
function display(rows, errors, strict) {
    var result = [];
    var seen = {};
    rows.forEach(function (row) {
        var tag = trim(row && row.tag).toLowerCase();
        var format = trim(row && row.format) || 'image';
        var device = trim(row && row.device) || 'all';
        var id = trim(row && row.id);
        var auth = trim(row && row.auth);
        var position = trim(row && row.position);
        if (FORMER_HOME_POSITIONS.indexOf(position) !== -1) {
            position = '';
        }
        if (!tag && !id && !auth) {
            return;
        }
        if (!/^[a-z0-9_-]{1,40}$/.test(tag)) {
            errors.push('Invalid tag "' + tag + '": use lowercase letters, numbers, - or _');
        } else if (seen[tag]) {
            errors.push('Duplicate tag "' + tag + '"');
        } else if (!Object.prototype.hasOwnProperty.call(DISPLAY_FORMATS, format)) {
            errors.push('Placement "' + tag + '": unknown format "' + format + '"');
        } else if (DISPLAY_DEVICES.indexOf(device) === -1) {
            errors.push('Placement "' + tag + '": unknown device "' + device + '"');
        } else if (!isPositiveInt(id) || !auth) {
            errors.push('Placement "' + tag + '": the numeric ad unit id or its auth is missing');
        } else if (DISPLAY_POSITIONS.indexOf(position) === -1) {
            errors.push('Placement "' + tag + '": unknown position "' + position + '"');
        } else if (position === 'category_sidebar' && device !== 'desktop' && (strict || device === 'mobile')) {
            errors.push('Placement "' + tag + '": the category sidebar is only shown on desktop, set its device to Desktop');
        } else {
            seen[tag] = true;
            result.push({
                tag: tag,
                format: format,
                type: DISPLAY_FORMATS[format],
                device: position === 'category_sidebar' ? 'desktop' : device,
                id: Number(id),
                auth: auth,
                position: position
            });
        }
    });
    return result;
}

/**
 * Push Notifications: ad unit ID and auth, and when the permission prompt may be shown (always with consent): after a
 * purchase (the order confirmation page, the default) or after a number of pages (default 2); if the shopper did not
 * answer, it is not shown again until repeatDays have passed (default 30; 0: on every visit).
 * @param {Object} raw - preference values (iriosPushEnabled, iriosPushAdUnit, iriosPushAuth, iriosPushTrigger,
 *     iriosPushAfterPages, iriosPushRepeatDays)
 * @param {string[]} errors - collects the reason when push is turned off
 * @returns {Object|null} {id, auth, trigger, afterPages, repeatDays} or null when off
 */
function push(raw, errors) {
    if (raw.iriosPushEnabled !== true) {
        return null;
    }
    var id = trim(raw.iriosPushAdUnit);
    var auth = trim(raw.iriosPushAuth);
    if (!isPositiveInt(id) || !auth) {
        errors.push('Push Notifications: the Ad unit ID or the Ad unit auth is missing');
        return null;
    }
    var afterPages = trim(raw.iriosPushAfterPages);
    var repeatDays = trim(raw.iriosPushRepeatDays);
    return {
        id: Number(id),
        auth: auth,
        trigger: trim(raw.iriosPushTrigger) === 'after_pages' ? 'after_pages' : 'after_purchase',
        afterPages: isPositiveInt(afterPages) ? Number(afterPages) : 2,
        repeatDays: /^[0-9]{1,4}$/.test(repeatDays) ? Number(repeatDays) : 30
    };
}

/**
 * Sensitive categories (health): the IDs of the site catalog categories the merchant marked, one per line (commas are
 * accepted too), without blanks or repetitions. Whether each one exists is checked in Business Manager when saving.
 * @param {*} value - preference value (text)
 * @returns {string[]} category IDs
 */
function sensitiveCategoryIds(value) {
    var ids = [];
    trim(value).split(/[\r\n,]+/).forEach(function (id) {
        var clean = id.trim();
        if (clean && ids.indexOf(clean) === -1) {
            ids.push(clean);
        }
    });
    return ids;
}

/**
 * Validated settings from the raw site preference values.
 * @param {Object} raw - preference values by key (iriosEnabled, iriosJsDomain…)
 * @returns {Object} settings with `configured` (false: the storefront stays exactly as without the cartridge) and
 *     `errors` (to be logged)
 */
function build(raw) {
    var errors = [];
    var jsDomain = normalizeDomain(raw.iriosJsDomain);
    var storeId = isPositiveInt(raw.iriosStoreId) ? Number(trim(raw.iriosStoreId)) : null;
    if (trim(raw.iriosJsDomain) && !jsDomain) {
        errors.push('Invalid IRIOS Media domain "' + trim(raw.iriosJsDomain) + '"');
    }
    if (trim(raw.iriosStoreId) && storeId === null) {
        errors.push('Invalid store id "' + trim(raw.iriosStoreId) + '": a positive number');
    }
    var consentMode = trim(raw.iriosConsentMode);
    var slots = sponsoredSlots(parseRows(raw.iriosSponsoredSlots, 'Sponsored Products slots', errors), errors);
    var displayList = display(parseRows(raw.iriosDisplay, 'Display placements', errors), errors);
    var sponsoredEnabled = raw.iriosSponsoredEnabled === true && slots.length > 0;
    return {
        configured: raw.iriosEnabled === true && jsDomain !== '' && storeId !== null,
        jsDomain: jsDomain,
        storeId: storeId,
        consentMode: CONSENT_MODES.indexOf(consentMode) === -1 ? 'sfra' : consentMode,
        sponsoredEnabled: sponsoredEnabled,
        sponsoredUnits: sponsoredEnabled ? sponsoredUnits(slots) : [],
        sponsoredLabel: trim(raw.iriosSponsoredLabel),
        keepSingleResult: raw.iriosKeepSingleResult !== false && sponsoredEnabled,
        displayEnabled: raw.iriosDisplayEnabled === true && displayList.length > 0,
        display: raw.iriosDisplayEnabled === true ? displayList : [],
        displayInGridAfter: isPositiveInt(raw.iriosDisplayInGridAfter) ? Number(trim(raw.iriosDisplayInGridAfter)) : 6,
        push: push(raw, errors),
        // The storefront's own selectors, as written in Business Manager; selectors.js validates and completes them
        selectorsRaw: trim(raw.iriosSelectors),
        // Privacy (sensitive.js): categories whose pages and products are never tied to a shopper, and searches too
        sensitiveCategories: sensitiveCategoryIds(raw.iriosSensitiveCategories),
        sensitiveSearch: raw.iriosSensitiveSearch === true,
        errors: errors
    };
}

module.exports = {
    CONSENT_MODES: CONSENT_MODES,
    DISPLAY_POSITIONS: DISPLAY_POSITIONS,
    DISPLAY_FORMATS: DISPLAY_FORMATS,
    DISPLAY_DEVICES: DISPLAY_DEVICES,
    MAX_SLOTS: MAX_SLOTS,
    normalizeDomain: normalizeDomain,
    sponsoredSlots: sponsoredSlots,
    sponsoredUnits: sponsoredUnits,
    display: display,
    push: push,
    sensitiveCategoryIds: sensitiveCategoryIds,
    build: build
};
