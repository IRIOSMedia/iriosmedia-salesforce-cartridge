'use strict';

/**
 * Stock notices to the IRIOS Media sync service: when an order is placed, the products whose stock it took are sent
 * to POST https://<IRIOS Media domain>/v1/webhooks/salesforce/<Store ID>, so that a product that runs out stops being
 * advertised within seconds instead of at the next periodic read. Only the product ids travel: the service reads them
 * again with its API client.
 *
 * Nothing to configure. The notice is signed (X-Irios-Signature, HMAC-SHA256 of the body in base64) with a secret the
 * cartridge generates the first time and keeps in the custom object IriosSyncSecret. Not in a site preference: the
 * storefront cannot write those (quota object.SitePreferencesPO.readonly, which no try/catch stops and which fails the
 * whole request). The sync service reads that secret through the IRIOS Media feed (GET .../sync), with the API client
 * it already uses, so it is never copied by hand.
 *
 * It never breaks the checkout: a short timeout, and any failure is only logged (the periodic read still catches the
 * change).
 */

var SECRET_TYPE = 'IriosSyncSecret';
var SECRET_ID = 'stock-notices';
var TIMEOUT_MS = 2000;
var MAX_PRODUCTS = 100;

/**
 * @param {Object} config - settings.load()
 * @returns {string} where the notices go, or '' when IRIOS Media is not set up on this site
 */
function url(config) {
    return config && config.configured ? 'https://' + config.jsDomain + '/v1/webhooks/salesforce/' + config.storeId : '';
}

/** The secret kept in the custom object, or '' when there is none yet. */
function storedSecret(CustomObjectMgr) {
    var object = CustomObjectMgr.getCustomObject(SECRET_TYPE, SECRET_ID);
    var value = object ? object.custom.value : null;
    return value && String(value).length >= 32 ? String(value) : '';
}

/** The secret the notices are signed with; generated and kept in the custom object the first time. */
function secret() {
    var CustomObjectMgr = require('dw/object/CustomObjectMgr');
    var stored = storedSecret(CustomObjectMgr);
    if (stored) {
        return stored;
    }
    var Encoding = require('dw/crypto/Encoding');
    var SecureRandom = require('dw/crypto/SecureRandom');
    var generated = Encoding.toHex(new SecureRandom().nextBytes(24));
    try {
        require('dw/system/Transaction').wrap(function () {
            var object = CustomObjectMgr.getCustomObject(SECRET_TYPE, SECRET_ID)
                || CustomObjectMgr.createCustomObject(SECRET_TYPE, SECRET_ID);
            object.custom.value = generated;
        });
        return generated;
    } catch (e) {
        // Another request created it at the same moment: theirs is the one kept
        stored = storedSecret(CustomObjectMgr);
        if (stored) {
            return stored;
        }
        throw e;
    }
}

/** HMAC-SHA256 of the body with the secret, in base64. */
function signature(body, key) {
    var Encoding = require('dw/crypto/Encoding');
    var Mac = require('dw/crypto/Mac');
    return Encoding.toBase64(new Mac(Mac.HMAC_SHA_256).digest(body, key));
}

/**
 * Ids of the products of an order (the variant of a line, not its master), without repeats.
 * @param {dw.order.Order} order - the order just placed
 * @returns {string[]} product ids
 */
function productIds(order) {
    var ids = [];
    var lines = order && order.productLineItems ? order.productLineItems.toArray() : [];
    lines.forEach(function (line) {
        var id = line.productID;
        if (id && ids.indexOf(id) < 0) {
            ids.push(id);
        }
    });
    return ids.slice(0, MAX_PRODUCTS);
}

/**
 * Sends the notice for the products of an order. Never throws.
 * @param {Object} config - settings.load()
 * @param {dw.order.Order} order - the order just placed
 * @returns {boolean} whether the service accepted it
 */
function send(config, order) {
    var target = url(config);
    var ids = productIds(order);
    if (!target || !ids.length) {
        return false;
    }
    var logger = require('dw/system/Logger').getLogger('irios', 'irios');
    try {
        var body = JSON.stringify({ product_ids: ids });
        var HTTPClient = require('dw/net/HTTPClient');
        var client = new HTTPClient();
        client.setTimeout(TIMEOUT_MS);
        client.open('POST', target);
        client.setRequestHeader('Content-Type', 'application/json');
        client.setRequestHeader('X-Irios-Signature', signature(body, secret()));
        client.send(body);
        if (client.statusCode >= 200 && client.statusCode < 300) {
            return true;
        }
        logger.warn('IRIOS Media stock notice for order {0} answered {1}', order.orderNo, client.statusCode);
    } catch (e) {
        logger.warn('IRIOS Media stock notice for order {0} not sent: {1}', order.orderNo, e.message);
    }
    return false;
}

/**
 * What the sync service needs to receive and check the notices (GET .../sync of the IRIOS Media feed).
 * @param {Object} config - settings.load()
 * @returns {{webhookUrl: ?string, webhookSecret: ?string}} nulls when IRIOS Media is not set up on this site
 */
function sync(config) {
    var target = url(config);
    return {
        webhookUrl: target || null,
        webhookSecret: target ? secret() : null
    };
}

module.exports = {
    SECRET_TYPE: SECRET_TYPE,
    SECRET_ID: SECRET_ID,
    url: url,
    secret: secret,
    signature: signature,
    productIds: productIds,
    send: send,
    sync: sync
};
