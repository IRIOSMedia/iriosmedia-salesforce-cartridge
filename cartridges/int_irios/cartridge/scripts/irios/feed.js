'use strict';

/**
 * Orders and customers of this site as the IRIOS Media sync service reads them, **with the identifiers already
 * hashed in Salesforce**: the service never receives an email, a phone or a name in clear. It is the same contract as
 * the IRIOS Media module for Magento (`uids` with `crm`, `emailSha256`, `phoneSha256` and `browserId`), so both are
 * read the same way.
 *
 * Pure (no `dw.*` require): it only reads the properties of the objects it is given, so it can be tested outside
 * Salesforce. `hash` is the SHA-256 the caller provides (`identity.sha256Hex` inside B2C Commerce).
 */

var identity = require('*/cartridge/scripts/irios/identity');

/** A dw collection, a Java list or an array, as an array. */
function list(value) {
    if (!value) {
        return [];
    }
    if (Array.isArray(value)) {
        return value;
    }
    if (typeof value.toArray === 'function') {
        return value.toArray();
    }
    var out = [];
    for (var i = 0; i < (Number(value.length) || 0); i += 1) {
        out.push(value[i]);
    }
    return out;
}

/** The amount of a dw.value.Money, or null when the order does not have it. */
function money(price) {
    if (price === null || price === undefined) {
        return null;
    }
    if (typeof price === 'number') {
        return price;
    }
    if (price.available === false) {
        return null;
    }
    var amount = Number(price.value);
    return isNaN(amount) ? null : amount;
}

/** The value of a dw.value.EnumValue, or the string itself. */
function enumValue(enumeration) {
    if (enumeration === null || enumeration === undefined) {
        return null;
    }
    return typeof enumeration === 'object' && 'value' in enumeration ? enumeration.value : String(enumeration);
}

/** An ISO 8601 instant in UTC, which is what the sync service reads. */
function instant(date) {
    if (!date) {
        return null;
    }
    return typeof date.toISOString === 'function' ? date.toISOString() : String(date);
}

/** Country, region and postcode of an address: the only things of it that IRIOS Media gets. */
function address(from) {
    if (!from) {
        return null;
    }
    return {
        country: enumValue(from.countryCode),
        region: from.stateCode || null,
        postcode: from.postalCode || null
    };
}

/**
 * A paid order → what the sync service reads. Amounts in the order's currency; `gross` says whether they already
 * include taxes (the site's taxation policy).
 *
 * @param {dw.order.Order} order - the order
 * @param {boolean} gross - the site's taxation policy is gross (prices include taxes)
 * @param {Function} hash - sha256 hex
 * @returns {Object} the order with its identifiers hashed
 */
function order(o, gross, hash) {
    var billing = o.billingAddress;
    var country = billing ? enumValue(billing.countryCode) : null;
    var uids = identity.hashedUids(o.customerNo, o.customerEmail,
        billing ? billing.phone : null, country, hash);
    uids.browserId = identity.browserUid(o.custom ? o.custom.iriosUid : null);
    var subtotal = money(o.merchandizeTotalGrossPrice);
    var total = money(o.adjustedMerchandizeTotalGrossPrice);
    if (!gross) {
        subtotal = money(o.merchandizeTotalNetPrice);
        total = money(o.adjustedMerchandizeTotalNetPrice);
    }
    return {
        id: o.orderNo,
        number: o.orderNo,
        createdAt: instant(o.creationDate),
        updatedAt: instant(o.lastModified),
        status: enumValue(o.status),
        confirmationStatus: enumValue(o.confirmationStatus),
        paymentStatus: enumValue(o.paymentStatus),
        // What the shopper answered in the storefront, kept on the order when it was placed
        consent: o.custom ? o.custom.iriosConsent === true : false,
        registered: !!o.customerNo,
        uids: uids,
        address: address(billing),
        currency: o.currencyCode,
        gross: !!gross,
        total: money(o.totalGrossPrice),
        subtotal: subtotal,
        tax: money(o.totalTax),
        shipping: money(gross ? o.shippingTotalGrossPrice : o.shippingTotalNetPrice),
        discount: subtotal !== null && total !== null && subtotal > total ? round(subtotal - total) : 0,
        items: list(o.productLineItems).map(function (item) {
            return line(item, gross);
        })
    };
}

/** A line of the order: unit prices, with taxes when the site works in gross. */
function line(item, gross) {
    var quantity = Number(item.quantityValue || (item.quantity && item.quantity.value) || 0);
    var base = money(item.basePrice);
    var paid = money(gross ? item.adjustedGrossPrice : item.adjustedNetPrice);
    return {
        productId: item.productID,
        // A variant is its own product in IRIOS Media; the master is what carries the brand and the categories
        parentId: item.product && item.product.variant && item.product.masterProduct
            ? item.product.masterProduct.ID : null,
        quantity: quantity,
        price: base,
        priceAfterDiscounts: paid !== null && quantity > 0 ? round(paid / quantity) : base
    };
}

function round(amount) {
    return Math.round(amount * 100) / 100;
}

/**
 * A registered customer → what the sync service reads: their identifiers hashed and, of their address, only the
 * country, the region and the postcode.
 *
 * @param {dw.customer.Profile} profile - the customer's profile
 * @param {Function} hash - sha256 hex
 * @returns {Object} the customer with their identifiers hashed
 */
function customer(profile, hash) {
    var preferred = profile.addressBook ? profile.addressBook.preferredAddress : null;
    var country = preferred ? enumValue(preferred.countryCode) : null;
    var phone = profile.phoneMobile || profile.phoneHome || profile.phoneBusiness;
    return {
        id: profile.customerNo,
        createdAt: instant(profile.creationDate),
        updatedAt: instant(profile.lastModified),
        uids: identity.hashedUids(profile.customerNo, profile.email, phone, country, hash),
        address: address(preferred)
    };
}

module.exports = { order: order, customer: customer, list: list, money: money, address: address, instant: instant };
