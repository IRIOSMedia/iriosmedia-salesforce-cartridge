'use strict';

/**
 * Shopper consent for IRIOS Media (personalised advertising), on the server: needed to return uids in Irios-Context
 * and to keep the IRIOS uid on the order. Without consent there are still ads (contextual), but no tracker, uids or
 * session.
 *
 * Modes (site preference iriosConsentMode):
 * - sfra: the tracking consent of SFRA (ConsentTracking-SetConsent, SetSession before SFRA 7), kept in the session's
 *   privacy cache;
 * - external: a consent platform (OneTrust, Cookiebot…) tells it in the browser with window.IriosSfcc.setConsent(),
 *   which stores the `irios_consent` cookie ("1" yes, "0" no) that is read here;
 * - always: the merchant handles consent elsewhere and every visitor counts as consenting.
 */

var cookies = require('*/cartridge/scripts/irios/cookies');

var COOKIE = 'irios_consent';

/**
 * @param {Object} req - SFRA request
 * @param {Object} settings - validated settings (settings.load())
 * @returns {boolean} whether the shopper consented to IRIOS Media
 */
function granted(req, settings) {
    switch (settings.consentMode) {
        case 'always':
            return true;
        case 'external':
            return cookies.value(COOKIE) === '1';
        default: // sfra
            return !!(req && req.session && req.session.privacyCache && req.session.privacyCache.get('consent') === true);
    }
}

module.exports = { COOKIE: COOKIE, granted: granted };
