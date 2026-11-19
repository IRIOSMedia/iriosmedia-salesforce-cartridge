'use strict';

var server = require('server');
var pageContext = require('*/cartridge/scripts/irios/pageContext');
var viewData = require('*/cartridge/scripts/irios/viewData');

server.extend(module.superModule);

/** Order confirmation (Thank You page); a GET or a POST depending on the SFRA version: append works for both. */
server.append('Confirm', function (req, res, next) {
    viewData.setPage(res, pageContext.context('CONFIRMATION'));
    next();
});

module.exports = server.exports();
