'use strict';

var server = require('server');
var pageContext = require('*/cartridge/scripts/irios/pageContext');
var viewData = require('*/cartridge/scripts/irios/viewData');
var events = require('*/cartridge/scripts/irios/events');

server.extend(module.superModule);

function basket() {
    return require('dw/order/BasketMgr').getCurrentBasket();
}

/** Cart page (never cached: it is the shopper's): CHECKOUT, with the cart-view of its lines. */
server.append('Show', function (req, res, next) {
    viewData.setPage(res, pageContext.context('CHECKOUT'), [events.cartView(basket())]);
    next();
});

/** Add to cart (AJAX): add-to-cart with the quantity added. */
server.append('AddProduct', function (req, res, next) {
    var data = res.getViewData();
    var pid = req.form && req.form.pid;
    if (!data.error && pid) {
        var product = require('dw/catalog/ProductMgr').getProduct(pid);
        var price = product && product.priceModel ? product.priceModel.price : null;
        var line = events.line(pid, price, req.form.quantity);
        viewData.addEvents(res, line ? [{ id: 'add-to-cart', products: [line] }] : []);
    }
    next();
});

// Removing a line or changing its quantity: the line before the change is read first (prepend), so that the event
// carries the difference. It waits in the view data, the only place a route may keep something for a later step (SFRA's
// req is not extensible), and it is taken out again before the JSON answer is written. Nothing here may break the cart.
var LINE_BEFORE = 'iriosLineBefore';

function remember(req, res, next) {
    try {
        var kept = {};
        kept[LINE_BEFORE] = events.findLine(basket(), req.querystring.uuid);
        res.setViewData(kept);
    } catch (e) {
        log().error('IRIOS Media cart line not read: {0}', e.message);
    }
    next();
}

/** Adds the cart change to the JSON answer, unless the change failed, and takes the remembered line out of it. */
function addCartChange(res, quantityAfter) {
    try {
        var data = res.getViewData();
        var before = data[LINE_BEFORE] || null;
        delete data[LINE_BEFORE];
        if (!data.error) {
            viewData.addEvents(res, [events.cartChange(before, quantityAfter)]);
        }
    } catch (e) {
        log().error('IRIOS Media cart event not added: {0}', e.message);
    }
}

function log() {
    return require('dw/system/Logger').getLogger('irios', 'irios');
}

server.prepend('RemoveProductLineItem', remember);
server.append('RemoveProductLineItem', function (req, res, next) {
    addCartChange(res, 0);
    next();
});

server.prepend('UpdateQuantity', remember);
server.append('UpdateQuantity', function (req, res, next) {
    addCartChange(res, req.querystring.quantity);
    next();
});

module.exports = server.exports();
