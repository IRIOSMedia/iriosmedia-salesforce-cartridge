'use strict';

/**
 * IRIOS Media uids of the shopper who is logged in: CRM (customer number), EMAIL_SHA_256 (SHA-256 of the trimmed,
 * lowercased email, in hex) and PHONE_SHA_256 (SHA-256 of the phone in E.164), the same as the IRIOS Media plugin for
 * WooCommerce and the sync service. Only with consent; guests have none (the browser id, irs1P, is set by the IRIOS
 * script).
 */

function sha256Hex(text) {
    var MessageDigest = require('dw/crypto/MessageDigest');
    var Bytes = require('dw/util/Bytes');
    var Encoding = require('dw/crypto/Encoding');
    var digest = new MessageDigest(MessageDigest.DIGEST_SHA_256);
    return Encoding.toHex(digest.digestBytes(new Bytes(text, 'UTF-8'))).toLowerCase();
}

/**
 * Calling code of the countries the storefront can normalise a national number for. B2C Commerce has no phone number
 * library, so a number written in national format can only be converted when its country is one of these; any other
 * country needs the number in international format (+34…, 0034…). A wrong number must never be sent: it would be
 * hashed into somebody else's identifier.
 */
var CALLING_CODES = {
    AR: '54', AT: '43', AU: '61', BE: '32', BR: '55', CA: '1', CH: '41', CL: '56', CO: '57', CZ: '420',
    DE: '49', DK: '45', EC: '593', ES: '34', FI: '358', FR: '33', GB: '44', GR: '30', IE: '353', IT: '39',
    MX: '52', NL: '31', NO: '47', NZ: '64', PE: '51', PL: '48', PT: '351', RO: '40', SE: '46', US: '1', UY: '598'
};

/** How many digits a national number has in each of those countries, to reject what is clearly not a phone. */
var NATIONAL_LENGTH = { ES: [9], PT: [9], FR: [9], IT: [9, 10], DE: [10, 11], GB: [10], US: [10], CA: [10] };

/**
 * Phone in E.164 (+ and digits). A number already written in international format (+34…, 0034…) is taken as it is;
 * a national one is only converted when the country is known, and its leading 0 (trunk prefix) is dropped.
 * @param {string} phone - phone as typed
 * @param {string} [country] - ISO 3166-1 alpha-2 of the address, if the storefront knows it
 * @returns {string|null} E.164, or null when it cannot be converted
 */
function e164(phone, country) {
    var text = String(phone || '').trim();
    if (!text) {
        return null;
    }
    var international = /^\+/.test(text) || /^00/.test(text.replace(/[^0-9+]/g, ''));
    var digits = text.replace(/[^0-9]/g, '');
    if (international) {
        digits = digits.replace(/^00/, '');
        return /^[1-9][0-9]{7,14}$/.test(digits) ? '+' + digits : null;
    }
    var code = CALLING_CODES[String(country || '').trim().toUpperCase()];
    if (!code) {
        return null;
    }
    var national = digits.replace(/^0+/, '');
    var lengths = NATIONAL_LENGTH[String(country).trim().toUpperCase()];
    if (lengths && lengths.indexOf(national.length) === -1) {
        return null;
    }
    return /^[1-9][0-9]{6,13}$/.test(national) ? '+' + code + national : null;
}

/**
 * Browser uuid from the irs1P cookie ("fc:<uuid>"), lowercased and without the prefix; null if missing or with
 * another format (tampered values are not kept).
 * @param {string} cookie - irs1P value
 * @returns {string|null} uuid
 */
function browserUid(cookie) {
    var value = String(cookie || '');
    if (value.indexOf('fc:') !== 0) {
        return null;
    }
    var uuid = value.slice(3);
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid) ? uuid.toLowerCase() : null;
}

/**
 * The email as it is hashed: trimmed and lowercased. Text without an "@" after its first character is not an email
 * and is never hashed, here or in the feed: it would become an identifier of nobody.
 * @param {string} email - email as typed
 * @returns {string|null} the email to hash, or null
 */
function cleanEmail(email) {
    var clean = String(email || '').trim().toLowerCase();
    return clean.indexOf('@') > 0 ? clean : null;
}

/**
 * @param {dw.customer.Customer} customer - current customer (req.currentCustomer.raw)
 * @param {Function} [hash] - sha256 hex (for tests)
 * @returns {Array} [{namespace, uid}]
 */
function uids(customer, hash) {
    var digest = hash || sha256Hex;
    if (!customer || !customer.authenticated || !customer.profile) {
        return [];
    }
    var result = [];
    var profile = customer.profile;
    if (profile.customerNo) {
        result.push({ namespace: 'CRM', uid: String(profile.customerNo) });
    }
    var email = cleanEmail(profile.email);
    if (email) {
        result.push({ namespace: 'EMAIL_SHA_256', uid: digest(email) });
    }
    var country = profile.addressBook && profile.addressBook.preferredAddress
        ? profile.addressBook.preferredAddress.countryCode : null;
    var phone = e164(profile.phoneMobile, country) || e164(profile.phoneHome, country)
        || e164(profile.phoneBusiness, country);
    if (phone) {
        result.push({ namespace: 'PHONE_SHA_256', uid: digest(phone) });
    }
    return result;
}

/**
 * The uids of a shopper with what the storefront knows of them, already hashed: this is what leaves Salesforce, and
 * the sync service never sees an email or a phone in clear.
 * @param {string} customerNo - customer number, or null for a guest
 * @param {string} email - email as typed
 * @param {string} phone - phone as typed
 * @param {string} country - ISO 3166-1 alpha-2 of their address, to read a national phone number
 * @param {Function} [hash] - sha256 hex (for tests)
 * @returns {Object} {crm, emailSha256, phoneSha256}
 */
function hashedUids(customerNo, email, phone, country, hash) {
    var digest = hash || sha256Hex;
    var clean = cleanEmail(email);
    var e = e164(phone, country);
    return {
        crm: customerNo ? String(customerNo) : null,
        emailSha256: clean ? digest(clean) : null,
        phoneSha256: e ? digest(e) : null
    };
}

module.exports = {
    uids: uids,
    hashedUids: hashedUids,
    cleanEmail: cleanEmail,
    sha256Hex: sha256Hex,
    e164: e164,
    browserUid: browserUid,
    CALLING_CODES: CALLING_CODES
};
