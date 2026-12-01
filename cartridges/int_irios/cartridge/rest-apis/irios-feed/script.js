'use strict';

/**
 * IRIOS Media feed: the orders, the customers and the consent withdrawals of a site as the IRIOS Media sync service
 * reads them, **with the
 * identifiers already hashed here**. The service never receives an email, a phone or a name in clear, and its API
 * client does not need access to the Orders or the Customers API of SCAPI: only to this endpoint (scope
 * `c_irios_feed`) and to the catalog.
 *
 * It is a SCAPI Custom API and not a storefront controller on purpose: a storefront session cannot read somebody
 * else's order (site preference "Limit Storefront Order Access"), and the storefront must not expose this at all.
 *
 * Paging is by cursor (`c_cursor`, the position in the result) over the orders or customers modified since
 * `c_updatedSince`, sorted by modification date (the withdrawals: recorded since, sorted by `revokedAt`).
 * `nextCursor` is null on the last page.
 *
 * Orders with a product of a sensitive category (health, see scripts/irios/sensitive.js) are left out: the purchase
 * never reaches IRIOS Media. A page then has fewer elements than `c_limit`, and the cursor still moves by `c_limit`.
 */

var RESTResponseMgr = require('dw/system/RESTResponseMgr');
var Logger = require('dw/system/Logger');

var DEFAULT_LIMIT = 100;
var MAX_LIMIT = 500;
var ERROR_TYPE = 'https://api.commercecloud.salesforce.com/documentation/error/v1/custom-errors/irios-feed-failed';

/** A query parameter as text, or '' when it is not there. */
function param(name) {
    var map = request.httpParameterMap; // eslint-disable-line no-undef
    var value = map.get(name);
    return value && value.submitted ? String(value.stringValue || '').trim() : '';
}

/** The page to read: from `c_cursor` (the position in the result) and `c_limit`. */
function page() {
    var cursor = parseInt(param('c_cursor'), 10);
    var limit = parseInt(param('c_limit'), 10);
    return {
        start: isNaN(cursor) || cursor < 0 ? 0 : cursor,
        limit: isNaN(limit) || limit < 1 ? DEFAULT_LIMIT : Math.min(limit, MAX_LIMIT)
    };
}

/**
 * `c_updatedSince` as a Date; the beginning of time when it is not given (the first read of a store takes
 * everything). An unreadable date is treated as not given rather than failing: the sync service would retry it the
 * same way for ever.
 *
 * @returns {Date} since when
 */
function since() {
    var text = param('c_updatedSince');
    if (!text) {
        return new Date(0);
    }
    var date = new Date(text);
    return isNaN(date.getTime()) ? new Date(0) : date;
}

/**
 * Reads one page of an iterator and closes it: `limit` elements from `start`, without the ones `map` leaves out
 * (null), so the cursor is always a position in the result.
 *
 * @param {dw.util.SeekableIterator} iterator - the result of the search
 * @param {Object} where - {start, limit}
 * @param {Function} map - what to send for each element, null to leave it out
 * @returns {Object} {data, nextCursor}
 */
function read(iterator, where, map) {
    var data = [];
    var seen = 0;
    try {
        if (where.start > 0) {
            iterator.forward(where.start);
        }
        while (iterator.hasNext() && seen < where.limit) {
            seen += 1;
            var mapped = map(iterator.next());
            if (mapped) {
                data.push(mapped);
            }
        }
        return {
            data: data,
            nextCursor: iterator.hasNext() ? String(where.start + where.limit) : null
        };
    } finally {
        iterator.close();
    }
}

/** The same answer for any failure: the sync service retries, and nothing of the shopper is ever in the message. */
function failed(what, error) {
    Logger.getLogger('irios', 'irios').error('IRIOS Media feed ({0}): {1}', what, error.message);
    RESTResponseMgr.createError(500, 'irios-feed-failed', 'IRIOS Media feed failed',
        'The feed could not be read. See the irios log of the instance.').render();
}

/**
 * Paid orders modified since `c_updatedSince`, with the identifiers hashed. Only confirmed and paid orders: an order
 * that is not cashed is not a purchase. Never an order with a sensitive product.
 */
exports.getIriosOrders = function () {
    try {
        var OrderMgr = require('dw/order/OrderMgr');
        var Order = require('dw/order/Order');
        var TaxMgr = require('dw/order/TaxMgr');
        var feed = require('*/cartridge/scripts/irios/feed');
        var identity = require('*/cartridge/scripts/irios/identity');
        var sensitive = require('*/cartridge/scripts/irios/sensitive');
        var gross = TaxMgr.getTaxationPolicy() === TaxMgr.TAX_POLICY_GROSS;
        var PaymentMgr = require('dw/order/PaymentMgr');
        var paymentName = function (id) {
            var method = PaymentMgr.getPaymentMethod(id);
            return method ? method.name : null;
        };
        var orderNo = param('c_orderNo');
        var iterator = orderNo
            ? OrderMgr.searchOrders('orderNo = {0} AND confirmationStatus = {1} AND paymentStatus = {2}', null,
                orderNo, Order.CONFIRMATION_STATUS_CONFIRMED, Order.PAYMENT_STATUS_PAID)
            : OrderMgr.searchOrders(
                'lastModified >= {0} AND confirmationStatus = {1} AND paymentStatus = {2} AND status != {3}',
                'lastModified asc', since(), Order.CONFIRMATION_STATUS_CONFIRMED, Order.PAYMENT_STATUS_PAID,
                Order.ORDER_STATUS_FAILED);
        RESTResponseMgr.createSuccess(read(iterator, page(), function (order) {
            return sensitive.order(order) ? null : feed.order(order, gross, identity.sha256Hex, paymentName);
        })).render();
    } catch (e) {
        failed('orders', e);
    }
};
exports.getIriosOrders.public = true;

/**
 * Registered customers whose latest answer to IRIOS Media is yes (`Profile.custom.iriosConsent`), modified since
 * `c_updatedSince`, with the identifiers hashed.
 */
exports.getIriosCustomers = function () {
    try {
        var CustomerMgr = require('dw/customer/CustomerMgr');
        var feed = require('*/cartridge/scripts/irios/feed');
        var identity = require('*/cartridge/scripts/irios/identity');
        var customerNo = param('c_customerNo');
        var iterator = customerNo
            ? CustomerMgr.searchProfiles('customerNo = {0} AND custom.iriosConsent = {1}', null, customerNo, true)
            : CustomerMgr.searchProfiles('custom.iriosConsent = {0} AND lastModified >= {1}', 'lastModified asc',
                true, since());
        RESTResponseMgr.createSuccess(read(iterator, page(), function (profile) {
            return feed.customer(profile, identity.sha256Hex);
        })).render();
    } catch (e) {
        failed('customers', e);
    }
};
exports.getIriosCustomers.public = true;

/**
 * Consent withdrawals recorded since `c_updatedSince` (custom objects IriosRevocation, see
 * scripts/irios/revocation.js): the shoppers the sync service erases in IRIOS Media, with the same uids as an order.
 */
exports.getIriosRevocations = function () {
    try {
        var CustomObjectMgr = require('dw/object/CustomObjectMgr');
        var feed = require('*/cartridge/scripts/irios/feed');
        var revocation = require('*/cartridge/scripts/irios/revocation');
        var iterator = CustomObjectMgr.queryCustomObjects(revocation.TYPE, 'custom.revokedAt >= {0}',
            'custom.revokedAt asc', since());
        RESTResponseMgr.createSuccess(read(iterator, page(), feed.revocation)).render();
    } catch (e) {
        failed('revocations', e);
    }
};
exports.getIriosRevocations.public = true;

/**
 * Where the cartridge sends its stock notices and the secret it signs them with (scripts/irios/stockNotice.js), for
 * the sync service to check them. Nulls when IRIOS Media is not set up on the site.
 */
exports.getIriosSync = function () {
    try {
        var settings = require('*/cartridge/scripts/irios/settings');
        var stockNotice = require('*/cartridge/scripts/irios/stockNotice');
        RESTResponseMgr.createSuccess(stockNotice.sync(settings.load())).render();
    } catch (e) {
        failed('sync', e);
    }
};
exports.getIriosSync.public = true;

exports.ERROR_TYPE = ERROR_TYPE;
