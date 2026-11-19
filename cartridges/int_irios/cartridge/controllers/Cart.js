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
// carries the difference.
function remember(req, res, next) {
    req.iriosLineBefore = events.findLine(basket(), req.querystring.uuid);
    next();
}

server.prepend('RemoveProductLineItem', remember);
server.append('RemoveProductLineItem', function (req, res, next) {
    if (!res.getViewData().error) {
        viewData.addEvents(res, [events.cartChange(req.iriosLineBefore, 0)]);
    }
    next();
});

server.prepend('UpdateQuantity', remember);
server.append('UpdateQuantity', function (req, res, next) {
    if (!res.getViewData().error) {
        viewData.addEvents(res, [events.cartChange(req.iriosLineBefore, req.querystring.quantity)]);
    }
    next();
});

module.exports = server.exports();
