'use strict';

var server = require('server');
var pageContext = require('*/cartridge/scripts/irios/pageContext');
var viewData = require('*/cartridge/scripts/irios/viewData');
var events = require('*/cartridge/scripts/irios/events');
var sensitive = require('*/cartridge/scripts/irios/sensitive');

server.extend(module.superModule);

/** Product page: PRODUCT_DETAIL with its category path; sensitive when its product (or one of its variants) is. */
server.append('Show', function (req, res, next) {
    var model = res.getViewData().product;
    var product = model && model.id ? require('dw/catalog/ProductMgr').getProduct(model.id) : null;
    viewData.setPage(res, pageContext.context('PRODUCT_DETAIL', {
        category: pageContext.productCategoryPath(product),
        sensitive: sensitive.productPage(product)
    }), [events.productView(product)]);
    next();
});

module.exports = server.exports();
