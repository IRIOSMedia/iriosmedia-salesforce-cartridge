'use strict';

/**
 * Orders, customers and consent withdrawals of this site as the IRIOS Media sync service reads them, **with the identifiers already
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
 * The uids of somebody who did not consent: the same keys, all of them empty. Nothing that identifies the shopper
 * leaves Salesforce without their yes.
 *
 * @returns {Object} {crm, emailSha256, phoneSha256, browserId}, all null
 */
function noUids() {
    return { crm: null, emailSha256: null, phoneSha256: null, browserId: null };
}

/**
 * A paid order → what the sync service reads. Amounts in the order's currency; `gross` says whether they already
 * include taxes (the site's taxation policy). Only an order placed with consent carries the shopper's identifiers
 * and the traits of their address; any other order is the purchase alone.
 *
 * @param {dw.order.Order} order - the order
 * @param {boolean} gross - the site's taxation policy is gross (prices include taxes)
 * @param {Function} hash - sha256 hex
 * @param {Function} [paymentName] - the name of a payment method from its ID (dw.order.PaymentMgr), or null
 * @returns {Object} the order with its identifiers hashed
 */
function order(o, gross, hash, paymentName) {
    var consented = !!(o.custom && o.custom.iriosConsent === true);
    var billing = o.billingAddress;
    var uids = noUids();
    if (consented) {
        var country = billing ? enumValue(billing.countryCode) : null;
        uids = identity.hashedUids(o.customerNo, o.customerEmail, billing ? billing.phone : null, country, hash);
        uids.browserId = identity.browserUid(o.custom.iriosUid);
    }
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
        consent: consented,
        registered: !!o.customerNo,
        uids: uids,
        address: consented ? address(billing) : null,
        currency: o.currencyCode,
        gross: !!gross,
        total: money(o.totalGrossPrice),
        subtotal: subtotal,
        tax: money(o.totalTax),
        shipping: money(gross ? o.shippingTotalGrossPrice : o.shippingTotalNetPrice),
        discount: subtotal !== null && total !== null && subtotal > total ? round(subtotal - total) : 0,
        // The same amounts without taxes, as B2C Commerce computed them line by line with each line's own tax rate:
        // exact on a gross site too, also when the order mixes tax rates
        subtotalNet: money(o.merchandizeTotalNetPrice),
        discountNet: difference(o.merchandizeTotalNetPrice, o.adjustedMerchandizeTotalNetPrice),
        shippingNet: money(o.adjustedShippingTotalNetPrice),
        taxTotal: money(o.totalTax),
        // By the names the shopper saw at the checkout
        paymentMethod: paymentMethods(o, paymentName),
        shippingMethod: shippingMethods(o),
        items: list(o.productLineItems).map(function (item) {
            return line(item, gross);
        })
    };
}

/** The distinct names that are not empty, in their order and joined with ", "; null when there is none. */
function names(values) {
    var out = [];
    values.forEach(function (value) {
        var text = value === null || value === undefined ? '' : String(value).trim();
        if (text && out.indexOf(text) === -1) {
            out.push(text);
        }
    });
    return out.length ? out.join(', ') : null;
}

/**
 * The payment methods of the order (more than one when, for example, a gift certificate paid part of it): each by its
 * name, or by its ID when the method no longer exists.
 *
 * @param {dw.order.Order} o - the order
 * @param {Function} [paymentName] - the name of a payment method from its ID, or null
 * @returns {string|null} the names, joined with ", "
 */
function paymentMethods(o, paymentName) {
    return names(list(o.paymentInstruments).map(function (instrument) {
        var id = instrument.paymentMethod;
        var name = id && typeof paymentName === 'function' ? paymentName(String(id)) : null;
        return name || id;
    }));
}

/**
 * The shipping methods of the order's shipments, each by its display name (or its ID when it has none).
 *
 * @param {dw.order.Order} o - the order
 * @returns {string|null} the names, joined with ", "
 */
function shippingMethods(o) {
    return names(list(o.shipments).map(function (shipment) {
        var method = shipment.shippingMethod;
        return (method && method.displayName) || shipment.shippingMethodID;
    }));
}

/**
 * What a discount took off: `before` minus `after`, never negative; null when either amount is missing.
 *
 * @param {dw.value.Money} before - the amount before the discounts
 * @param {dw.value.Money} after - the amount after them
 * @returns {number|null} the discount, positive
 */
function difference(before, after) {
    var from = money(before);
    var to = money(after);
    if (from === null || to === null) {
        return null;
    }
    return from > to ? round(from - to) : 0;
}

/** An amount of a line divided by its quantity (4 decimals, so quantity × unit gives back the line), or null. */
function unit(amount, quantity) {
    return amount !== null && quantity > 0 ? Math.round((amount / quantity) * 10000) / 10000 : null;
}

/**
 * A line of the order: unit prices, with taxes when the site works in gross, and the line's own amounts with and
 * without taxes, before and after its product discounts (order discounts are on the order, in `discountNet`).
 */
function line(item, gross) {
    var quantity = Number(item.quantityValue || (item.quantity && item.quantity.value) || 0);
    var base = money(item.basePrice);
    var paid = money(gross ? item.adjustedGrossPrice : item.adjustedNetPrice);
    var netPrice = money(item.netPrice);
    var grossPrice = money(item.grossPrice);
    var adjustedNetPrice = money(item.adjustedNetPrice);
    var adjustedGrossPrice = money(item.adjustedGrossPrice);
    var taxRate = Number(item.taxRate);
    return {
        productId: item.productID,
        // A variant is its own product in IRIOS Media; the master is what carries the brand and the categories
        parentId: item.product && item.product.variant && item.product.masterProduct
            ? item.product.masterProduct.ID : null,
        quantity: quantity,
        price: base,
        priceAfterDiscounts: paid !== null && quantity > 0 ? round(paid / quantity) : base,
        taxRate: item.taxRate === null || item.taxRate === undefined || isNaN(taxRate) ? null : taxRate,
        // The whole line (all its units), exact as B2C Commerce keeps them
        netPrice: netPrice,
        grossPrice: grossPrice,
        tax: money(item.tax),
        adjustedNetPrice: adjustedNetPrice,
        adjustedGrossPrice: adjustedGrossPrice,
        adjustedTax: money(item.adjustedTax),
        // The same per unit: the line divided by its quantity
        unitPriceNet: unit(netPrice, quantity),
        unitPriceGross: unit(grossPrice, quantity),
        adjustedUnitPriceNet: unit(adjustedNetPrice, quantity),
        adjustedUnitPriceGross: unit(adjustedGrossPrice, quantity)
    };
}

function round(amount) {
    return Math.round(amount * 100) / 100;
}

/** The preferred address of a profile, or null. */
function preferredAddress(profile) {
    return profile.addressBook ? profile.addressBook.preferredAddress : null;
}

/**
 * The identifiers of a registered customer, hashed: customer number, email and phone (the mobile, else the home,
 * else the business one, read with the country of their preferred address). The customers feed and the consent
 * withdrawals hash them the same way.
 *
 * @param {dw.customer.Profile} profile - the customer's profile
 * @param {Function} hash - sha256 hex
 * @returns {Object} {crm, emailSha256, phoneSha256}
 */
function customerUids(profile, hash) {
    var preferred = preferredAddress(profile);
    var country = preferred ? enumValue(preferred.countryCode) : null;
    var phone = profile.phoneMobile || profile.phoneHome || profile.phoneBusiness;
    return identity.hashedUids(profile.customerNo, profile.email, phone, country, hash);
}

/**
 * A registered customer → what the sync service reads: their identifiers hashed and, of their address, only the
 * country, the region and the postcode. Only a customer whose latest answer is yes carries them.
 *
 * @param {dw.customer.Profile} profile - the customer's profile
 * @param {Function} hash - sha256 hex
 * @returns {Object} the customer with their identifiers hashed
 */
function customer(profile, hash) {
    var consented = !!(profile.custom && profile.custom.iriosConsent === true);
    var uids = { crm: null, emailSha256: null, phoneSha256: null };
    return {
        id: profile.customerNo,
        createdAt: instant(profile.creationDate),
        updatedAt: instant(profile.lastModified),
        uids: consented ? customerUids(profile, hash) : uids,
        address: consented ? address(preferredAddress(profile)) : null
    };
}

/**
 * A consent withdrawal (custom object IriosRevocation) → what the sync service reads to erase that shopper in IRIOS
 * Media: the same uids as an order, already hashed when the withdrawal was recorded.
 *
 * @param {dw.object.CustomObject} revocation - the withdrawal
 * @returns {Object} {id, revokedAt, uids}
 */
function revocation(object) {
    var custom = object.custom || {};
    return {
        id: custom.ID,
        revokedAt: instant(custom.revokedAt),
        uids: {
            crm: custom.crm || null,
            emailSha256: custom.emailSha256 || null,
            phoneSha256: custom.phoneSha256 || null,
            browserId: custom.browserId || null
        }
    };
}

module.exports = {
    order: order,
    customer: customer,
    customerUids: customerUids,
    revocation: revocation,
    noUids: noUids,
    list: list,
    money: money,
    address: address,
    instant: instant
};
