'use strict';

var server = require('server');
var pageContext = require('*/cartridge/scripts/irios/pageContext');
var viewData = require('*/cartridge/scripts/irios/viewData');

server.extend(module.superModule);

server.append('Show', function (req, res, next) {
    viewData.setPage(res, pageContext.context('HOMEPAGE'));
    next();
});

module.exports = server.exports();
