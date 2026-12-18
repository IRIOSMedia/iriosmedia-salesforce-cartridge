'use strict';

/**
 * The shopper's answer to IRIOS Media, kept where the sync service can read it.
 *
 * - A logged-in customer's latest answer is `Profile.custom.iriosConsent`: yes when their consent is known as granted,
 *   no when they withdraw it, and whatever they answered when they place an order. The customers feed only gives the
 *   customers whose latest answer is yes. An order without consent after a yes is a withdrawal (CheckoutServices).
 * - A withdrawal is recorded as a custom object `IriosRevocation`, one for the browser (its IRIOS browser id) and one
 *   for the logged-in customer (customer number, email and phone already hashed), so the sync service can erase that
 *   shopper in IRIOS Media. Nothing in clear is stored: no email, no phone, no name.
 *
 * Recording is idempotent. The browser record is created once: a browser that consents again gets a new browser id
 * from IRIOS Media, so a second withdrawal from the same id changes nothing. The customer record is renewed (a new
 * `revokedAt`, so the feed gives it again) only when the customer said yes again since their last withdrawal. A
 * customer whose latest answer is already no, without a browser id, is not recorded at all: every yes that ends is
 * recorded as a withdrawal (on the storefront or at checkout), and a customer who never said yes was never sent. It
 * happens when another tab that still had the old consent learns of the no after the first one cleared the irs1P
 * cookie, also once the customer's record is gone (90 days).
 */

var TYPE = 'IriosRevocation';

/**
 * The key of a record: the browser id, or the customer number, with what it is in front.
 * @param {string} kind - 'browser' or 'customer'
 * @param {string} value - browser id or customer number
 * @returns {string} key of the custom object
 */
function key(kind, value) {
    return kind + '-' + value;
}

/**
 * Creates the record, or renews it when asked to; otherwise the record that is already there stays as it is.
 * Inside a transaction.
 */
function upsert(CustomObjectMgr, id, uids, renew, now) {
    var existing = CustomObjectMgr.getCustomObject(TYPE, id);
    if (existing && !renew) {
        return false;
    }
    var object = existing || CustomObjectMgr.createCustomObject(TYPE, id);
    object.custom.revokedAt = now;
    object.custom.crm = uids.crm || null;
    object.custom.emailSha256 = uids.emailSha256 || null;
    object.custom.phoneSha256 = uids.phoneSha256 || null;
    object.custom.browserId = uids.browserId || null;
    return true;
}

/**
 * Records a withdrawal of consent for this browser and, if somebody is logged in, for that customer, whose latest
 * answer becomes no.
 *
 * @param {string|null} browserId - the IRIOS browser id (a validated UUID), or null
 * @param {dw.customer.Profile|null} profile - the logged-in customer's profile, or null
 * @param {Function} [hash] - sha256 hex (for tests)
 * @returns {Object} {browser: boolean, customer: boolean}: whether each record was created or renewed
 */
function revoke(browserId, profile, hash) {
    var CustomObjectMgr = require('dw/object/CustomObjectMgr');
    var Transaction = require('dw/system/Transaction');
    var feed = require('*/cartridge/scripts/irios/feed');
    var digest = hash || require('*/cartridge/scripts/irios/identity').sha256Hex;
    var now = new Date();
    var result = { browser: false, customer: false };
    Transaction.wrap(function () {
        if (browserId) {
            result.browser = upsert(CustomObjectMgr, key('browser', browserId), { browserId: browserId }, false, now);
        }
        if (profile && profile.customerNo) {
            // A yes since the last withdrawal means IRIOS Media may hold new data of them: the record is renewed
            var saidYesAgain = profile.custom.iriosConsent === true;
            // Already no and no browser: nothing new to erase about them
            var repeated = profile.custom.iriosConsent === false && !browserId;
            if (!repeated) {
                result.customer = upsert(CustomObjectMgr, key('customer', profile.customerNo),
                    feed.customerUids(profile, digest), saidYesAgain, now);
            }
            profile.custom.iriosConsent = false;
        }
    });
    return result;
}

/**
 * A logged-in customer whose consent is known as granted: their latest answer is yes. Written only when it changes.
 *
 * @param {dw.customer.Profile} profile - the customer's profile
 * @returns {boolean} whether it was written
 */
function rememberYes(profile) {
    if (!profile || !profile.custom || profile.custom.iriosConsent === true) {
        return false;
    }
    require('dw/system/Transaction').wrap(function () {
        profile.custom.iriosConsent = true;
    });
    return true;
}

module.exports = { TYPE: TYPE, key: key, revoke: revoke, rememberYes: rememberYes };
