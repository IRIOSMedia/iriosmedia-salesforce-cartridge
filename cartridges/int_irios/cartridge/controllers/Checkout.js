'use strict';

var server = require('server');
var pageContext = require('*/cartridge/scripts/irios/pageContext');
var viewData = require('*/cartridge/scripts/irios/viewData');

server.extend(module.superModule);

server.append('Begin', function (req, res, next) {
    viewData.setPage(res, pageContext.context('CHECKOUT'), [{ id: 'checkout-step', value: 'checkout' }]);
    next();
});

module.exports = server.exports();
