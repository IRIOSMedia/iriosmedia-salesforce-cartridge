'use strict';

/**
 * The purchase is not sent by the cartridge: the IRIOS Media sync service reads the orders with the Salesforce API and
 * sends each one once. Here, when the order has been placed, the IRIOS browser id (irs1P cookie) is kept on it
 * (Order.custom.iriosUid), only with consent, so that the purchase can be attributed; iriosConsent records the answer.
 * Then the sync service is told which products' stock the order took (stockNotice), with or without consent: it is
 * catalog data, not the shopper's.
 */

var server = require('server');
var settings = require('*/cartridge/scripts/irios/settings');
var consent = require('*/cartridge/scripts/irios/consent');
var identity = require('*/cartridge/scripts/irios/identity');
var cookies = require('*/cartridge/scripts/irios/cookies');

server.extend(module.superModule);

server.append('PlaceOrder', function (req, res, next) {
    var data = res.getViewData();
    var config = settings.load();
    if (!config.configured || data.error || !data.orderID) {
        return next();
    }
    try {
        var OrderMgr = require('dw/order/OrderMgr');
        var order = data.orderToken ? OrderMgr.getOrder(data.orderID, data.orderToken) : OrderMgr.getOrder(data.orderID);
        if (order) {
            var granted = consent.granted(req, config);
            var uid = granted ? identity.browserUid(cookies.value('irs1P')) : null;
            var profile = order.customer ? order.customer.profile : null;
            require('dw/system/Transaction').wrap(function () {
                order.custom.iriosConsent = granted;
                if (uid) {
                    order.custom.iriosUid = uid;
                }
                if (profile) {
                    profile.custom.iriosConsent = granted;
                }
            });
            require('*/cartridge/scripts/irios/stockNotice').send(config, order);
        }
    } catch (e) {
        // Never break the checkout: the order is placed either way
        require('dw/system/Logger').getLogger('irios', 'irios').error('IRIOS Media uid not kept on order {0}: {1}', data.orderID, e.message);
    }
    return next();
});

module.exports = server.exports();
