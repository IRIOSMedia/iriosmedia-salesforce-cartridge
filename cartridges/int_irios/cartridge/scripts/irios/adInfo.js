'use strict';

/**
 * Texts of «About this ad» (DSA, art. 26), the same ones every IRIOS Media integration shows. They go in the
 * configuration so the storefront JS can build the dialog without another request.
 *
 * Each text is read from the `irios` resource bundle with the English wording as the default: a storefront that wants
 * them in its own language adds `irios.properties` to its cartridge, and one that does not still shows them.
 */

var Resource = require('dw/web/Resource');

var TEXTS = {
    button: ['irios.adinfo.button', 'Information about this ad'],
    title: ['irios.adinfo.title', 'About this ad'],
    why: ['irios.adinfo.why', 'Why am I seeing this ad?'],
    because: ['irios.adinfo.because', 'You are seeing this ad because of:'],
    noTargeting: ['irios.adinfo.notargeting', 'No information about you was used. It is shown to everyone who visits this part of the store.'],
    profiling: ['irios.adinfo.profiling', 'Information about you was used to choose it. You can change this as explained in the'],
    privacy: ['irios.adinfo.privacy', 'privacy policy'],
    advertiser: ['irios.adinfo.advertiser', 'About the advertiser'],
    name: ['irios.adinfo.name', 'Advertiser name'],
    payer: ['irios.adinfo.payer', 'Who paid for this ad'],
    unknown: ['irios.adinfo.unknown', 'Not available'],
    ok: ['irios.adinfo.ok', 'Got it'],
    sponsored: ['irios.adinfo.sponsored', 'Sponsored']
};

/** Why the ad was chosen, by IRIOS targeting reason. */
var REASONS = {
    SEARCH: ['irios.adinfo.reason.search', 'The search terms you have used.'],
    STORE_CATEGORY: ['irios.adinfo.reason.category', 'The content or products you are viewing on this page.'],
    PAGE_TYPE: ['irios.adinfo.reason.pagetype', 'The section of the store you are in (home page, search, product page…).'],
    LOCATION: ['irios.adinfo.reason.location', 'Your approximate location (country).'],
    LANGUAGE: ['irios.adinfo.reason.language', 'Your language.'],
    DEVICE: ['irios.adinfo.reason.device', 'Your device, operating system, browser or carrier.'],
    CUSTOM_PARAM: ['irios.adinfo.reason.custom', 'Information about you held by the store.'],
    SEGMENT: ['irios.adinfo.reason.segment', 'Your activity and history in this store.'],
    ADVERTISER_AUDIENCE: ['irios.adinfo.reason.audience', 'Your previous interaction with the advertiser.']
};

function text(entry) {
    var value = Resource.msg(entry[0], 'irios', null);
    return value && value !== entry[0] ? value : entry[1];
}

/**
 * @param {string} privacyUrl - the store's privacy policy page, or ''
 * @returns {Object} texts of the dialog, with its reasons
 */
function build(privacyUrl) {
    var out = { privacyUrl: privacyUrl || '' };
    Object.keys(TEXTS).forEach(function (key) {
        out[key] = text(TEXTS[key]);
    });
    out.reasons = {};
    Object.keys(REASONS).forEach(function (key) {
        out.reasons[key] = text(REASONS[key]);
    });
    return out;
}

module.exports = { build: build, TEXTS: TEXTS, REASONS: REASONS };
